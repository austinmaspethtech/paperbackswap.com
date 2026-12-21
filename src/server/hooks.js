// Requests that come from other sites, so they skip the same-site Origin check in api.js:
//   POST /api/hooks/stripe     Stripe webhook (Stripe-Signature, STRIPE_WEBHOOK_SECRET)
//   POST /api/hooks/easypost   EasyPost tracker webhook (X-Hmac-Signature, EASYPOST_WEBHOOK_SECRET)
//   POST /api/hooks/postmark   Postmark bounce / spam / suppression webhook (?token=POSTMARK_WEBHOOK_TOKEN)
//   POST /api/email/unsubscribe?u=&c=   one-click unsubscribe from an email (RFC 8058); the token is the key
// Each answers 200 quickly once it has checked who is calling; anything unknown is ignored.

import { ClubError } from './db.js';
import { verifyStripeSignature, verifyEasypostSignature } from './providers.js';
import { stripeEvent } from './kiosk.js';
import { trackingUpdate } from './postage.js';
import { postmarkWebhook, unsubscribeByToken } from './email.js';

const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export const isHookPath = (path) => /^\/api\/(hooks\/(stripe|easypost|postmark)|email\/unsubscribe)\/?$/.test(path);

function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function handleHook(req, { db, env = {}, now = new Date() }) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (req.method !== 'POST') return reply({ error: 'bad_request' }, 405);
  const raw = await req.text();
  try {
    if (path === '/api/email/unsubscribe') {
      return reply(await unsubscribeByToken(db, url.searchParams.get('u'), url.searchParams.get('c')));
    }
    if (path === '/api/hooks/stripe') {
      if (!(await verifyStripeSignature(raw, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, now))) return reply({ error: 'bad_signature' }, 400);
      return reply(await stripeEvent(db, JSON.parse(raw), now));
    }
    if (path === '/api/hooks/easypost') {
      if (!(await verifyEasypostSignature(raw, req.headers.get('x-hmac-signature'), env.EASYPOST_WEBHOOK_SECRET))) return reply({ error: 'bad_signature' }, 400);
      const ev = JSON.parse(raw);
      if (ev?.description !== 'tracker.updated' || !ev.result?.tracking_code) return reply({ ignored: true });
      // The time of the delivered scan, when EasyPost gives one (tracking_details[].datetime).
      const scan = (ev.result.tracking_details || []).filter((d) => d?.status === 'delivered').map((d) => d.datetime).filter(Boolean).sort()[0] || null;
      return reply(await trackingUpdate(db, ev.result.tracking_code, ev.result.status, now, scan));
    }
    if (path === '/api/hooks/postmark') {
      if (!env.POSTMARK_WEBHOOK_TOKEN || !sameText(url.searchParams.get('token') || '', env.POSTMARK_WEBHOOK_TOKEN)) return reply({ error: 'bad_signature' }, 401);
      return reply(await postmarkWebhook(db, JSON.parse(raw)));
    }
    return reply({ error: 'not_found' }, 404);
  } catch (e) {
    if (e instanceof ClubError) return reply({ error: e.code }, e.status);
    if (e instanceof SyntaxError) return reply({ error: 'bad_request' }, 400);
    console.error(e);
    return reply({ error: 'server' }, 500); // the sender retries later
  }
}
