// Server-side provider adapters: Stripe (payments), EasyPost (postage), Postmark (email).
// They talk to each vendor's REST API with fetch, so they run on Cloudflare Workers with no SDK.
//
// TEST MODE ONLY until Austin approves launch:
//  - Stripe refuses live keys (sk_live_ / rk_live_) unless PAYMENTS_LIVE = 'yes'.
//  - EasyPost refuses production keys (EZAK...) unless POSTAGE_LIVE = 'yes'.
//  - Postmark only delivers to EMAIL_TEST_ALLOW addresses unless EMAIL_LIVE = 'yes'.
// With no key at all, each one runs a stand-in that never leaves this server.
// Keys are Cloudflare secrets that Austin adds (docs/keys.md). None are in the repo.

const yes = (v) => String(v || '').toLowerCase() === 'yes';

export class ProviderError extends Error {
  constructor(provider, message, status = 502) { super(`${provider}: ${message}`); this.provider = provider; this.status = status; }
}

// ---------- Stripe ----------

/** Flattens { a: { b: 1 } } into Stripe's form encoding a[b]=1. */
export function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export function stripeMode(env = {}) {
  const key = env.STRIPE_SECRET_KEY || '';
  if (!key) return yes(env.PAYMENTS_LIVE) ? 'misconfigured' : 'stand-in';
  if (/^(sk|rk)_live_/.test(key) && !yes(env.PAYMENTS_LIVE)) return 'refused-live-key';
  return /^(sk|rk)_test_/.test(key) ? 'stripe-test' : 'stripe-live';
}

export function stripe(env = {}, fetchFn = globalThis.fetch) {
  const mode = stripeMode(env);
  // idem: Stripe Idempotency-Key, so a retried create or refund never happens twice.
  async function call(method, path, params, idem) {
    if (!['stripe-test', 'stripe-live'].includes(mode)) throw new ProviderError('stripe', `not available (${mode})`, 503);
    const res = await fetchFn(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded', ...(idem ? { 'idempotency-key': idem } : {}) },
      body: params ? formEncode(params).toString() : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ProviderError('stripe', data?.error?.message || `HTTP ${res.status}`);
    return data;
  }
  return {
    mode,
    /** A hosted Checkout page for one Kiosk payment. */
    createCheckout: ({ paymentId, name, amountCents, email, successUrl, cancelUrl }) =>
      call('POST', 'checkout/sessions', {
        mode: 'payment',
        client_reference_id: String(paymentId),
        customer_email: email,
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: { payment_id: String(paymentId) },
        payment_intent_data: { metadata: { payment_id: String(paymentId) }, description: `PaperBackSwap Kiosk: ${name}` },
        line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: amountCents, product_data: { name }, ...(yes(env.STRIPE_TAX) ? { tax_behavior: 'exclusive' } : {}) } } },
        // Stripe Tax stays off until PBS's accountant says which sales need it (STRIPE_TAX = 'yes').
        ...(yes(env.STRIPE_TAX) ? { automatic_tax: { enabled: true }, billing_address_collection: 'required' } : {}),
      }, `pbs-checkout-${paymentId}`),
    getCheckout: (sessionId) => call('GET', `checkout/sessions/${encodeURIComponent(sessionId)}`),
    refund: ({ paymentIntent, amountCents, paymentId }) => call('POST', 'refunds', { payment_intent: paymentIntent, amount: amountCents }, paymentId ? `pbs-refund-${paymentId}` : undefined),
  };
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Checks a Stripe-Signature header (t=...,v1=...) against the raw body. 5-minute tolerance. */
export async function verifyStripeSignature(rawBody, header, secret, now = new Date()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header).split(',').filter((p) => p.trim().startsWith('v1=')).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(now.getTime() / 1000 - t) > 300) return false;
  const want = await hmacHex(secret, `${t}.${rawBody}`);
  return sigs.some((s) => sameText(s, want));
}

// ---------- EasyPost ----------

export function easypostMode(env = {}) {
  const key = env.EASYPOST_API_KEY || '';
  if (!key) return yes(env.POSTAGE_LIVE) ? 'misconfigured' : 'stand-in';
  if (key.startsWith('EZAK') && !yes(env.POSTAGE_LIVE)) return 'refused-live-key';
  return key.startsWith('EZTK') ? 'easypost-test' : 'easypost-live';
}

const SERVICE = { MediaMail: 'media_mail', GroundAdvantage: 'ground_advantage' };

export function easypost(env = {}, fetchFn = globalThis.fetch) {
  const mode = easypostMode(env);
  async function call(method, path, body) {
    if (!['easypost-test', 'easypost-live'].includes(mode)) throw new ProviderError('easypost', `not available (${mode})`, 503);
    const res = await fetchFn(`https://api.easypost.com/v2/${path}`, {
      method,
      headers: { authorization: `Basic ${btoa(`${env.EASYPOST_API_KEY}:`)}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ProviderError('easypost', data?.error?.message || `HTTP ${res.status}`);
    return data;
  }
  const addr = (a) => ({ name: a.name, street1: a.line1, street2: a.line2 || undefined, city: a.city, state: a.state, zip: a.zip, country: 'US' });
  return {
    mode,
    /** Creates a shipment and returns USPS Media Mail and Ground Advantage rates. */
    async quote({ from, to, ounces, reference }) {
      const s = await call('POST', 'shipments', {
        shipment: {
          from_address: addr(from), to_address: addr(to), parcel: { weight: Number(ounces) }, reference,
          options: { special_rates_eligibility: 'USPS.MEDIAMAIL', label_format: 'PDF' },
        },
      });
      const rates = (s.rates || []).filter((r) => r.carrier === 'USPS' && SERVICE[r.service])
        .map((r) => ({ rateId: r.id, service: SERVICE[r.service], cents: Math.round(Number(r.rate) * 100), days: r.delivery_days ?? null }));
      return { shipmentId: s.id, rates };
    },
    async rates(shipmentId) {
      const s = await call('GET', `shipments/${encodeURIComponent(shipmentId)}`);
      return (s.rates || []).filter((r) => r.carrier === 'USPS' && SERVICE[r.service])
        .map((r) => ({ rateId: r.id, service: SERVICE[r.service], cents: Math.round(Number(r.rate) * 100), days: r.delivery_days ?? null }));
    },
    async buy({ shipmentId, rateId }) {
      const s = await call('POST', `shipments/${encodeURIComponent(shipmentId)}/buy`, { rate: { id: rateId } });
      return { tracking: s.tracking_code, labelUrl: s.postage_label?.label_pdf_url || s.postage_label?.label_url, cents: Math.round(Number(s.selected_rate?.rate || 0) * 100), service: SERVICE[s.selected_rate?.service] };
    },
    async refund({ shipmentId }) {
      const s = await call('POST', `shipments/${encodeURIComponent(shipmentId)}/refund`);
      return { refundStatus: s.refund_status };
    },
  };
}

/** EasyPost webhooks carry X-Hmac-Signature: hmac-sha256-hex=<hex of HMAC(body)>. */
export async function verifyEasypostSignature(rawBody, header, secret) {
  if (!secret || !header) return false;
  const want = `hmac-sha256-hex=${await hmacHex(secret.normalize('NFKD'), rawBody)}`;
  return sameText(String(header), want);
}

// ---------- Postmark ----------

export function postmarkMode(env = {}) {
  if (!env.POSTMARK_SERVER_TOKEN) return 'outbox';
  return yes(env.EMAIL_LIVE) ? 'postmark-live' : 'postmark-test';
}

/** Addresses the test site may really email (Austin's and testers'), from EMAIL_TEST_ALLOW. */
export function testAllowList(env = {}) {
  return new Set(String(env.EMAIL_TEST_ALLOW || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}

export function postmark(env = {}, fetchFn = globalThis.fetch) {
  const mode = postmarkMode(env);
  return {
    mode,
    /** Sends one email. Returns { id } or throws. ErrorCode 406 means Postmark has the address suppressed. */
    async send({ to, subject, text, html, tag, headers = [] }) {
      if (mode === 'outbox') throw new ProviderError('postmark', 'not available (outbox)', 503);
      const res = await fetchFn('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'x-postmark-server-token': env.POSTMARK_SERVER_TOKEN },
        body: JSON.stringify({
          From: env.EMAIL_FROM || 'PaperBackSwap Librarian <librarian@paperbackswap.com>',
          To: to, Subject: subject, TextBody: text, HtmlBody: html, Tag: tag,
          MessageStream: env.POSTMARK_STREAM || 'outbound', Headers: headers, TrackOpens: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ErrorCode) {
        const e = new ProviderError('postmark', data.Message || `HTTP ${res.status}`);
        e.code = data.ErrorCode;
        throw e;
      }
      return { id: data.MessageID };
    },
  };
}

/** Where each provider stands, for the Staff Desk and docs/keys.md. Never shows a key. */
export function providerStatus(env = {}) {
  return {
    payments: stripeMode(env), stripeTax: yes(env.STRIPE_TAX), postage: easypostMode(env), email: postmarkMode(env),
    emailTestAllow: testAllowList(env).size, labelsBucket: !!env.LABELS,
    webhooks: { stripe: !!env.STRIPE_WEBHOOK_SECRET, easypost: !!env.EASYPOST_WEBHOOK_SECRET, postmark: !!env.POSTMARK_WEBHOOK_TOKEN },
  };
}
