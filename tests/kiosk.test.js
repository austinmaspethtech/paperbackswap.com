// Kiosk payments, memberships, gift certificates, Printable Postage and email (test mode). PGlite, Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as kiosk from '../src/server/kiosk.js';
import { MEMBERSHIPS } from '../src/lib/rules.js';
import * as postage from '../src/server/postage.js';
import * as email from '../src/server/email.js';
import { requestCopy, moveRequestTo } from '../src/server/club.js';
import { stripeMode, easypostMode, postmarkMode, verifyStripeSignature, verifyEasypostSignature, formEncode } from '../src/server/providers.js';
import { handleHook } from '../src/server/hooks.js';
import { handle } from '../src/server/api.js';

const T0 = new Date('2026-12-10T15:00:00Z');
const days = (n) => new Date(T0.getTime() + n * 86400e3);
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
const opts = { env: {}, now: T0 };
const outbox = (template) => h.db.query(`SELECT * FROM email_outbox WHERE template = $1 ORDER BY id`, [template]);
const address = (id, city = 'Sampleton', state = 'OH') =>
  h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', $2, $3, '45402')`, [id, city, state]);

async function payByTestCard(memberId, body, now = T0) {
  const r = await kiosk.startCheckout(h.db, memberId, body, { env: {}, now });
  expect(r.redirect).toBe(`/test-checkout/?p=${r.paymentId}`);
  await kiosk.testPay(h.db, memberId, r.paymentId, { env: {}, now });
  return r.paymentId;
}

describe('provider safety switches', () => {
  it('stays in test mode unless Austin says launch', () => {
    expect(stripeMode({})).toBe('stand-in');
    expect(stripeMode({ STRIPE_SECRET_KEY: 'sk_test_x' })).toBe('stripe-test');
    expect(stripeMode({ STRIPE_SECRET_KEY: 'sk_live_x' })).toBe('refused-live-key');
    expect(stripeMode({ STRIPE_SECRET_KEY: 'sk_live_x', PAYMENTS_LIVE: 'yes' })).toBe('stripe-live');
    expect(stripeMode({ PAYMENTS_LIVE: 'yes' })).toBe('misconfigured'); // no stand-in once live
    expect(easypostMode({ EASYPOST_API_KEY: 'EZAKlive' })).toBe('refused-live-key');
    expect(easypostMode({ EASYPOST_API_KEY: 'EZTKtest' })).toBe('easypost-test');
    expect(postmarkMode({})).toBe('outbox');
    expect(postmarkMode({ POSTMARK_SERVER_TOKEN: 't' })).toBe('postmark-test');
  });

  it('refuses card payments with a live Stripe key', async () => {
    const a = await h.member('a');
    await expect(kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1 }, { env: { STRIPE_SECRET_KEY: 'sk_live_nope' }, now: T0 })).rejects.toEqual(err('payments_off'));
  });

  it('encodes Stripe form fields', () => {
    expect(formEncode({ a: 1, b: { c: 'x', d: { 0: { e: 2 } } } }).toString()).toBe('a=1&b%5Bc%5D=x&b%5Bd%5D%5B0%5D%5Be%5D=2');
  });
});

describe('Kiosk: Book Credits', () => {
  it('writes exactly one ledger entry per credit purchase, plus the 50c Kiosk fee on the receipt', async () => {
    const a = await h.member('a');
    const id = await payByTestCard(a, { item: 'credits', quantity: 3 });
    expect((await h.credits(a)).credits).toBe(3);
    const [p] = await h.db.query(`SELECT * FROM payments WHERE id = $1`, [id]);
    expect([p.price_cents, p.fee_cents, p.total_cents, p.status]).toEqual([1455, 50, 1505, 'paid']);
    const entries = await h.db.query(`SELECT * FROM ledger_entries WHERE external_ref LIKE $1`, [`payment:${id}%`]);
    expect(entries).toHaveLength(1);
    // Paying twice (webhook and return page both arrive) changes nothing.
    await kiosk.markPaid(h.db, id, { now: T0 });
    expect((await h.credits(a)).credits).toBe(3);
    expect(await h.lastMail(a, 'receipt')).toEqual({ paymentId: id });
  });

  it('prices 1-2 credits at $5 and 3+ at $4.85, and stops at 30 a month', async () => {
    const a = await h.member('a');
    await payByTestCard(a, { item: 'credits', quantity: 2 });
    expect((await h.db.query(`SELECT price_cents FROM payments`))[0].price_cents).toBe(1000);
    await payByTestCard(a, { item: 'credits', quantity: 28 });
    await expect(kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1 }, opts)).rejects.toEqual(err('credit_limit'));
    // A new month starts fresh.
    await expect(kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1 }, { env: {}, now: new Date('2027-01-02T12:00:00Z') })).resolves.toBeTruthy();
  });

  it('pays from PBS Money at once, and refuses when there is not enough', async () => {
    const a = await h.member('a', { moneyCents: 600 });
    const r = await kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1, payWith: 'money' }, opts);
    expect(r.paid).toBe(true);
    expect(await h.credits(a)).toMatchObject({ credits: 1, moneyCents: 100 });
    await expect(kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1, payWith: 'money' }, opts)).rejects.toEqual(err('not_enough_money_kiosk'));
    await expect(kiosk.startCheckout(h.db, a, { item: 'money', amountCents: 1000, payWith: 'money' }, opts)).rejects.toEqual(err('bad_request'));
  });

  it('tops up PBS Money in whole dollars from $5 to $100', async () => {
    const a = await h.member('a');
    await payByTestCard(a, { item: 'money', amountCents: 2000 });
    expect((await h.credits(a)).moneyCents).toBe(2000);
    await expect(kiosk.startCheckout(h.db, a, { item: 'money', amountCents: 250 }, opts)).rejects.toEqual(err('bad_amount'));
    await expect(kiosk.startCheckout(h.db, a, { item: 'money', amountCents: 1050 }, opts)).rejects.toEqual(err('bad_amount'));
  });

  it('only lets the stand-in test card pay when there is no Stripe key', async () => {
    const a = await h.member('a');
    const r = await kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1 }, opts);
    await expect(kiosk.testPay(h.db, a, r.paymentId, { env: { STRIPE_SECRET_KEY: 'sk_test_x' }, now: T0 })).rejects.toEqual(err('bad_request'));
    const b = await h.member('b');
    await expect(kiosk.testPay(h.db, b, r.paymentId, opts)).rejects.toEqual(err('not_found'));
  });
});

describe('Stripe Checkout (test mode, network faked)', () => {
  it('creates a Checkout Session and is paid by a signed webhook', async () => {
    const a = await h.member('a');
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200 });
    };
    const env = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
    const r = await kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 5 }, { env, fetch: fakeFetch, now: T0 });
    expect(r.redirect).toContain('checkout.stripe.com');
    expect(calls[0].url).toBe('https://api.stripe.com/v1/checkout/sessions');
    const sent = new URLSearchParams(calls[0].init.body);
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('2475'); // 5 x $4.85 + 50c
    expect(sent.get('metadata[payment_id]')).toBe(String(r.paymentId));
    expect(sent.get('customer_email')).toBeNull(); // Sample addresses are never sent to Stripe
    expect(calls[0].init.headers['idempotency-key']).toBe(`pbs-checkout-${r.paymentId}`);
    expect(sent.get('automatic_tax[enabled]')).toBeNull(); // Stripe Tax off until STRIPE_TAX = 'yes'

    const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', payment_status: 'paid', payment_intent: 'pi_1', amount_subtotal: 2475 } } });
    const t = Math.floor(T0.getTime() / 1000);
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('whsec_test'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const hook = (s) => handleHook(new Request('https://x.test/api/hooks/stripe', { method: 'POST', body, headers: { 'stripe-signature': s } }), { db: h.db, env, now: T0 });
    expect((await hook(`t=${t},v1=${'0'.repeat(64)}`)).status).toBe(400);
    expect((await hook(`t=${t},v1=${sig}`)).status).toBe(200);
    expect((await h.credits(a)).credits).toBe(5);
    expect((await h.db.query(`SELECT provider_payment FROM payments`))[0].provider_payment).toBe('pi_1');
    expect(await verifyStripeSignature(body, `t=${t},v1=${sig}`, 'whsec_test', days(1))).toBe(false); // too old
    // A session that expires unpaid is closed; a wrong amount is never credited.
    const r2 = await kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 1 }, { env, fetch: async () => new Response(JSON.stringify({ id: 'cs_test_2', url: 'https://checkout.stripe.com/x' })), now: T0 });
    expect(await kiosk.stripeEvent(h.db, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_2', payment_status: 'paid', amount_subtotal: 1 } } }, T0)).toEqual({ mismatch: true });
    expect(await kiosk.stripeEvent(h.db, { type: 'checkout.session.expired', data: { object: { id: 'cs_test_2' } } }, T0)).toEqual({ canceled: true });
    expect((await h.db.query(`SELECT status FROM payments WHERE id = $1`, [r2.paymentId]))[0].status).toBe('canceled');
  });
});

describe('memberships', () => {
  it('starts a year today, and a renewal starts the day after the current one ends', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    await payByTestCard(a, { item: 'limited' });
    let rows = await h.db.query(`SELECT level, starts_on::text AS s, ends_on::text AS e FROM memberships WHERE member_id = $1 ORDER BY starts_on`, [a]);
    expect(rows).toEqual([{ level: 'limited', s: '2026-12-10', e: '2027-12-09' }]);
    await payByTestCard(a, { item: 'standard' });
    rows = await h.db.query(`SELECT level, starts_on::text AS s, ends_on::text AS e FROM memberships WHERE member_id = $1 ORDER BY starts_on`, [a]);
    expect(rows[1]).toEqual({ level: 'standard', s: '2027-12-10', e: '2028-12-09' });
  });

  it('moves Limited to Standard for $10 and keeps the end date', async () => {
    const a = await h.member('a', { level: 'limited' });
    await expect(kiosk.startCheckout(h.db, (await h.member('b')), { item: 'upgrade' }, opts)).rejects.toEqual(err('upgrade_needs_limited'));
    const id = await payByTestCard(a, { item: 'upgrade' });
    const [m] = await h.db.query(`SELECT level, ends_on::text AS e FROM memberships WHERE member_id = $1`, [a]);
    expect(m).toEqual({ level: 'standard', e: '2027-12-31' });
    expect((await h.db.query(`SELECT total_cents FROM payments WHERE id = $1`, [id]))[0].total_cents).toBe(1050);
  });

  it('sends renewal reminders 30 and 7 days ahead, once each, and none when a renewal is queued', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    const b = await h.member('b', { level: 'alacarte' });
    await h.db.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on) VALUES ($1, 'standard', '2026-01-05', '2027-01-04'), ($2, 'standard', '2026-01-05', '2027-01-04'), ($2, 'limited', '2027-01-05', '2028-01-04')`, [a, b]);
    await kiosk.membershipDaily(h.db, T0);
    await kiosk.membershipDaily(h.db, T0);
    expect((await outbox('renew_30')).map((r) => Number(r.member_id))).toEqual([a]);
    await kiosk.membershipDaily(h.db, new Date('2026-12-29T12:00:00Z'));
    expect(await outbox('renew_7')).toHaveLength(1);
  });

  it('moves the newest wishes to the Reminder List when a membership ends, and puts them back on renewal within 14 days', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    await h.db.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on) VALUES ($1, 'limited', '2025-12-09', '2026-12-08')`, [a]);
    const works = [];
    for (let i = 0; i < 102; i++) {
      const w = await h.work(`Sample ${i}`);
      works.push(w.workId);
      await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3)`, [a, w.workId, new Date(Date.UTC(2026, 0, 1, 0, i))]);
    }
    const r = await kiosk.membershipDaily(h.db, T0);
    expect(r).toMatchObject({ ended: 1, trimmed: 1 });
    expect((await h.db.query(`SELECT count(*)::int AS n FROM wishes WHERE member_id = $1`, [a]))[0].n).toBe(100);
    const parked = await h.db.query(`SELECT work_id FROM parked_wishes ORDER BY added_at`);
    expect(parked.map((p) => Number(p.work_id))).toEqual(works.slice(100)); // the two newest
    expect((await h.db.query(`SELECT count(*)::int AS n FROM member_lists WHERE list = 'reminder'`))[0].n).toBe(2);
    expect(await h.lastMail(a, 'membership_ended')).toMatchObject({ parked: 2 });

    await payByTestCard(a, { item: 'standard' }, days(3));
    const back = await h.db.query(`SELECT added_at FROM wishes WHERE member_id = $1 AND work_id = $2`, [a, works[101]]);
    expect(new Date(back[0].added_at).toISOString()).toBe('2026-01-01T01:41:00.000Z'); // its old place in line
    expect((await h.db.query(`SELECT count(*)::int AS n FROM member_lists WHERE list = 'reminder'`))[0].n).toBe(0);
  });
});

describe('Limited Free Swaps expire with the year (Liese, Dec 17)', () => {
  it('takes back the unused part of a year\'s 30 when it ends, once, and a renewal brings 30 more', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    await payByTestCard(a, { item: 'limited' });
    expect((await h.credits(a)).freeSwaps).toBe(30);
    expect((await kiosk.membershipDaily(h.db, days(100))).freeSwapsExpired).toBe(0); // still in the year
    // 10 used during the year.
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, created_at) VALUES ($1, 'free_swap', -10, 'free_swap_used', $2)`, [a, days(40)]);
    const after = new Date('2027-12-12T15:00:00Z');
    expect((await kiosk.membershipDaily(h.db, after)).freeSwapsExpired).toBe(20);
    expect((await h.credits(a)).freeSwaps).toBe(0);
    expect(await h.lastMail(a, 'free_swaps_expired')).toMatchObject({ count: 20 });
    expect((await kiosk.membershipDaily(h.db, after)).freeSwapsExpired).toBe(0); // only once
    await payByTestCard(a, { item: 'limited' }, after);
    expect((await h.credits(a)).freeSwaps).toBe(30);
  });

  it('never takes more than the balance, and leaves imported members and Standard alone', async () => {
    const imported = await h.member('imported', { level: 'alacarte', freeSwaps: 12 });
    await h.db.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on, source) VALUES ($1, 'limited', '2025-01-01', '2025-12-31', 'import')`, [imported]);
    const std = await h.member('std', { level: 'alacarte' });
    await payByTestCard(std, { item: 'standard' });
    const low = await h.member('low', { level: 'alacarte' });
    await payByTestCard(low, { item: 'limited' });
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'free_swap', -27, 'adjust_balance')`, [low]); // staff took some away
    const out = await kiosk.membershipDaily(h.db, new Date('2027-12-12T15:00:00Z'));
    expect(out.freeSwapsExpired).toBe(3);
    expect((await h.credits(imported)).freeSwaps).toBe(12);
    expect((await h.credits(low)).freeSwaps).toBe(0);
  });

  it('a refunded Limited year is not expired a second time, and the strip shows the earliest end', async () => {
    const a = await h.member('a', { level: 'alacarte', freeSwaps: 12 }); // 12 came with the member
    const staff = await h.member('st'); await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
    const id = await payByTestCard(a, { item: 'limited' });
    await kiosk.refundPayment(h.db, staff, id, 'test', { override: true, now: days(1) });
    expect((await h.credits(a)).freeSwaps).toBe(12);
    await kiosk.membershipDaily(h.db, new Date('2027-12-12T15:00:00Z'));
    expect((await h.credits(a)).freeSwaps).toBe(12);
    const b = await h.member('b', { level: 'alacarte' });
    await payByTestCard(b, { item: 'limited' });
    await payByTestCard(b, { item: 'limited' }, days(5)); // early renewal
    const { glance } = await import('../src/server/club.js');
    expect((await glance(h.db, b, days(6))).freeSwapsEndOn).toBe('2027-12-09'); // the first year's end, not the second's
  });

  it('only sells the PBS Money amounts the page offers', async () => {
    const buyer = await h.member('buyer');
    await expect(kiosk.startCheckout(h.db, buyer, { item: 'gift', gift: { kind: 'money', moneyCents: 1500, toEmail: 'x@example.test', fromName: 'B' } }, opts)).rejects.toEqual(err('bad_amount'));
  });

  it('says when the Free Swaps end', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    await payByTestCard(a, { item: 'limited' });
    const { glance } = await import('../src/server/club.js');
    expect((await glance(h.db, a, T0)).freeSwapsEndOn).toBe('2027-12-09');
  });
});

describe('gift certificates', () => {
  it('emails a code to a friend, who redeems it once onto their Member Card', async () => {
    const buyer = await h.member('buyer');
    const friend = await h.member('friend');
    const id = await payByTestCard(buyer, { item: 'gift', gift: { kind: 'credits_5', toEmail: 'sample-friend@example.test', toName: 'Friend', fromName: 'Sample Buyer', note: 'Happy reading' } });
    expect((await h.db.query(`SELECT total_cents FROM payments WHERE id = $1`, [id]))[0].total_cents).toBe(2475);
    const [g] = await outbox('gift_certificate');
    expect(g.to_email).toBe('sample-friend@example.test');
    const code = (typeof g.data === 'string' ? JSON.parse(g.data) : g.data).code;
    expect(code).toMatch(/^PBS-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const stored = await h.db.query(`SELECT code_hash, code_last4 FROM gift_certificates`);
    expect(stored[0].code_hash).not.toContain(code.slice(4, 8)); // only a hash is stored

    await expect(kiosk.redeemGift(h.db, friend, 'PBS-AAAA-BBBB-CCCC', T0)).rejects.toEqual(err('bad_gift_code'));
    const r = await kiosk.redeemGift(h.db, friend, code.toLowerCase().replace(/-/g, ' '), T0);
    expect(r).toMatchObject({ redeemed: true, gave: '5 Book Credits' });
    expect((await h.credits(friend)).credits).toBe(5);
    await expect(kiosk.redeemGift(h.db, friend, code, T0)).rejects.toEqual(err('gift_used'));
    const given = (await kiosk.kioskInfo(h.db, buyer, opts)).gifts;
    expect(given).toEqual([expect.objectContaining({ what: '5 Book Credits', toName: 'Friend', last4: code.slice(-4), status: 'redeemed' })]);
    expect(JSON.stringify(given)).not.toContain(code); // the buyer sees only the last 4

    // Once delivered (held, in test mode), the outbox no longer keeps the code.
    await email.deliverOutbox(h.db);
    const after = (await outbox('gift_certificate'))[0];
    expect(JSON.stringify(after.data)).not.toContain(code);
  });

  it('sells PBS Money gift certificates by card only, and they never expire', async () => {
    const buyer = await h.member('buyer');
    const friend = await h.member('friend', { level: 'alacarte' });
    const g = { kind: 'money', moneyCents: 2500, toEmail: 'x@example.test', fromName: 'B' };
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'money_cents', 5000, 'test')`, [buyer]);
    await expect(kiosk.startCheckout(h.db, buyer, { item: 'gift', gift: g, payWith: 'money' }, opts)).rejects.toEqual(err('bad_request'));
    await expect(kiosk.startCheckout(h.db, buyer, { item: 'gift', gift: { ...g, moneyCents: 2550 } }, opts)).rejects.toEqual(err('bad_amount'));
    expect((await h.credits(buyer)).moneyCents).toBe(5000);
    await payByTestCard(buyer, { item: 'gift', gift: g });
    const code = (await outbox('gift_certificate')).map((x) => (typeof x.data === 'string' ? JSON.parse(x.data) : x.data).code).pop();
    const later = new Date(T0.getTime() + 3 * 365 * 864e5); // years later: still good
    await kiosk.redeemGift(h.db, friend, code, later);
    expect((await h.credits(friend)).moneyCents).toBe(2500);
  });

  it('gives a year of membership', async () => {
    const buyer = await h.member('buyer');
    const friend = await h.member('friend', { level: 'alacarte' });
    await payByTestCard(buyer, { item: 'gift', gift: { kind: 'standard_year', toEmail: 'x@example.test', fromName: 'B' } });
    const codes = (await outbox('gift_certificate')).map((g) => (typeof g.data === 'string' ? JSON.parse(g.data) : g.data).code);
    await kiosk.redeemGift(h.db, friend, codes[0], T0);
    expect((await h.credits(friend)).moneyCents).toBe(0);
    expect((await h.db.query(`SELECT level, source FROM memberships WHERE member_id = $1`, [friend]))[0]).toEqual({ level: 'standard', source: 'gift' });
  });

  it('stops guessing after 10 tries an hour', async () => {
    const a = await h.member('a');
    for (let i = 0; i < 10; i++) await expect(kiosk.redeemGift(h.db, a, 'PBS-AAAA-BBBB-CCC' + 'D', T0)).rejects.toEqual(err('bad_gift_code'));
    await expect(kiosk.redeemGift(h.db, a, 'PBS-AAAA-BBBB-CCCD', T0)).rejects.toEqual(err('too_many_tries'));
  });
});

describe('refunds', () => {
  it('takes back unspent credits, returns PBS Money, and logs it', async () => {
    const staff = await h.member('staff');
    const a = await h.member('a', { moneyCents: 2000 });
    const r = await kiosk.startCheckout(h.db, a, { item: 'credits', quantity: 2, payWith: 'money' }, opts);
    await expect(kiosk.refundPayment(h.db, staff, r.paymentId, '', opts)).rejects.toEqual(err('note_needed'));
    await kiosk.refundPayment(h.db, staff, r.paymentId, 'Bought by mistake', opts);
    expect(await h.credits(a)).toMatchObject({ credits: 0, moneyCents: 2000 });
    await expect(kiosk.refundPayment(h.db, staff, r.paymentId, 'again', opts)).rejects.toEqual(err('bad_status'));
    expect((await h.db.query(`SELECT action FROM staff_actions`))[0].action).toBe('refund');
    expect(await h.lastMail(a, 'refund')).toEqual({ paymentId: r.paymentId });
  });

  it('refuses when the credits were already spent', async () => {
    const staff = await h.member('staff');
    const a = await h.member('a');
    const id = await payByTestCard(a, { item: 'credits', quantity: 1 });
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', -1, 'request_hold')`, [a]);
    await expect(kiosk.refundPayment(h.db, staff, id, 'Asked for it', opts)).rejects.toEqual(err('already_spent'));
  });
});

describe('Printable Postage (stand-in)', () => {
  async function accepted({ level = 'limited', money = 2000 } = {}) {
    const sender = await h.member('sender', { level, moneyCents: money });
    const reader = await h.member('reader', { credits: 1 });
    await address(sender, 'Dayton', 'OH'); await address(reader, 'Macon', 'GA');
    const { isbn } = await h.work('Sample Birdie');
    const copy = await h.post(sender, isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', T0);
    return { sender, reader, requestId };
  }

  it('quotes Media Mail and Ground Advantage, charges postage + fee from PBS Money, gives a Free Swap', async () => {
    const { sender, requestId } = await accepted();
    const q = await postage.quote(h.db, sender, requestId, 12, opts);
    expect(q.rates.map((r) => r.service)).toEqual(['media_mail', 'ground_advantage']);
    expect(q.courtesy).toBe(true); // Limited: one courtesy fee a quarter
    const first = await postage.buyLabel(h.db, sender, requestId, { ounces: 12, rateId: q.rates[0].rateId }, opts);
    expect(first.tracking).toMatch(/^TEST/);
    expect(await h.credits(sender)).toMatchObject({ moneyCents: 2000 - 463, freeSwaps: 1 });
    await expect(postage.buyLabel(h.db, sender, requestId, { ounces: 12, rateId: q.rates[0].rateId }, opts)).rejects.toEqual(err('label_exists'));
  });

  it('tells the member whether their free label is ready, and when the next one comes', async () => {
    const { sender, requestId } = await accepted({ level: 'standard' });
    expect(await postage.freeLabelStatus(h.db, sender, T0)).toMatchObject({ kind: 'month', available: true });
    const q = await postage.quote(h.db, sender, requestId, 8, opts);
    await postage.buyLabel(h.db, sender, requestId, { ounces: 8, rateId: q.rates[0].rateId }, opts);
    const used = await postage.freeLabelStatus(h.db, sender, opts.now);
    expect(used).toMatchObject({ kind: 'month', available: false });
    expect(used.renewsOn).toBe('2027-01-01');
  });

  it('free label status: Limited is per quarter, A la Carte has none', async () => {
    const lim = await accepted();
    expect(await postage.freeLabelStatus(h.db, lim.sender, T0)).toEqual({ level: 'limited', kind: 'quarter', available: true, renewsOn: '2027-01-01' });
    const alc = await h.member('alc', { level: 'alacarte' });
    expect(await postage.freeLabelStatus(h.db, alc, T0)).toMatchObject({ kind: 'none', available: false });
  });

  it('charges the 55c fee once the courtesy fee is used, and Standard earns no Free Swap', async () => {
    const { sender, reader, requestId } = await accepted({ level: 'standard' });
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', 1, 'opening_balance')`, [reader]);
    const { isbn } = await h.work('Sample Second');
    const r2 = (await requestCopy(h.db, reader, await h.post(sender, isbn), T0)).requestId;
    await moveRequestTo(h.db, sender, r2, 'accepted', T0);
    const q1 = await postage.quote(h.db, sender, requestId, 8, opts);
    expect(q1).toMatchObject({ courtesy: true, feeCents: 0, freeSwap: false });
    await postage.buyLabel(h.db, sender, requestId, { ounces: 8, rateId: q1.rates[0].rateId }, opts);
    const q2 = await postage.quote(h.db, sender, r2, 8, opts);
    expect(q2).toMatchObject({ courtesy: false, feeCents: 55 });
    await postage.buyLabel(h.db, sender, r2, { ounces: 8, rateId: q2.rates[0].rateId }, opts);
    expect(await h.credits(sender)).toMatchObject({ moneyCents: 2000 - 463 - 463 - 55, freeSwaps: 0 });
    // Next month the courtesy fee is back.
    expect((await postage.quote(h.db, sender, r2, 8, { env: {}, now: new Date('2027-01-03T12:00:00Z') })).courtesy).toBe(true);
  });

  it('voids an unused label: money back and the Free Swap taken back', async () => {
    const { sender, requestId } = await accepted();
    const q = await postage.quote(h.db, sender, requestId, 20, opts);
    expect(q.rates).toHaveLength(1); // over a pound: Media Mail only
    const { labelId } = await postage.buyLabel(h.db, sender, requestId, { ounces: 20, rateId: q.rates[0].rateId }, opts);
    await postage.voidLabel(h.db, sender, labelId, opts);
    expect(await h.credits(sender)).toMatchObject({ moneyCents: 2000, freeSwaps: 0 });
    await expect(postage.voidLabel(h.db, sender, labelId, opts)).rejects.toEqual(err('label_used'));
  });

  it('marks the book mailed on the first scan and emails the reader', async () => {
    const { sender, reader, requestId } = await accepted();
    const q = await postage.quote(h.db, sender, requestId, 10, opts);
    const { labelId, tracking } = await postage.buyLabel(h.db, sender, requestId, { ounces: 10, rateId: q.rates[0].rateId }, opts);
    await postage.testScan(h.db, sender, labelId, opts);
    const [r] = await h.db.query(`SELECT status, tracking FROM requests WHERE id = $1`, [requestId]);
    expect(r).toEqual({ status: 'mailed', tracking });
    expect(await h.lastMail(reader, 'book_mailed')).toEqual({ requestId });
    await expect(postage.voidLabel(h.db, sender, labelId, opts)).rejects.toEqual(err('label_used'));
  });

  it('refuses when PBS Money is short, and only the sender can buy', async () => {
    const { sender, reader, requestId } = await accepted({ money: 100 });
    const q = await postage.quote(h.db, sender, requestId, 8, opts);
    await expect(postage.buyLabel(h.db, sender, requestId, { ounces: 8, rateId: q.rates[0].rateId }, opts)).rejects.toEqual(err('not_enough_money_postage'));
    await expect(postage.quote(h.db, reader, requestId, 8, opts)).rejects.toEqual(err('not_yours'));
    await expect(postage.quote(h.db, sender, requestId, 0, opts)).rejects.toEqual(err('bad_weight'));
  });

  it('accepts a signed EasyPost tracker webhook', async () => {
    const { sender, requestId } = await accepted();
    const q = await postage.quote(h.db, sender, requestId, 10, opts);
    const { tracking } = await postage.buyLabel(h.db, sender, requestId, { ounces: 10, rateId: q.rates[0].rateId }, opts);
    const body = JSON.stringify({ description: 'tracker.updated', result: { tracking_code: tracking, status: 'in_transit' } });
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('epsecret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = 'hmac-sha256-hex=' + [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(await verifyEasypostSignature(body, sig, 'epsecret')).toBe(true);
    const res = await handleHook(new Request('https://x.test/api/hooks/easypost', { method: 'POST', body, headers: { 'x-hmac-signature': sig } }), { db: h.db, env: { EASYPOST_WEBHOOK_SECRET: 'epsecret' }, now: T0 });
    expect(await res.json()).toEqual({ markedMailed: true });
  });
});

describe('email', () => {
  it('queues a note for every step of a swap from the requests table', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader', { credits: 2 });
    const { isbn } = await h.work('Sample Birdie');
    const r1 = (await requestCopy(h.db, reader, await h.post(sender, isbn), T0)).requestId;
    expect(await h.lastMail(sender, 'request_to_answer')).toEqual({ requestId: r1 });
    await moveRequestTo(h.db, sender, r1, 'declined', T0);
    expect(await h.lastMail(reader, 'request_canceled')).toEqual({ requestId: r1, why: 'declined' });
    const r2 = (await requestCopy(h.db, reader, await h.post(sender, isbn), T0)).requestId;
    await moveRequestTo(h.db, sender, r2, 'accepted', T0);
    await moveRequestTo(h.db, sender, r2, 'mailed', T0);
    await moveRequestTo(h.db, reader, r2, 'received', T0);
    expect(await h.lastMail(sender, 'book_received')).toEqual({ requestId: r2, problem: false });
  });

  it('sends nothing for imported history', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader');
    const { isbn } = await h.work();
    const copy = await h.post(sender, isbn);
    await h.db.tx(async (t) => {
      await t.query(`SELECT set_config('pbs.no_email', 'on', true)`);
      await t.query(`INSERT INTO requests (copy_id, requester_id, sender_id, credits_held) VALUES ($1, $2, $3, 1)`, [copy, reader, sender]);
    });
    expect((await h.db.query(`SELECT count(*)::int AS n FROM email_outbox`))[0].n).toBe(0);
  });

  it('renders in the Librarian voice, with plain text and an unsubscribe link for optional emails', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader', { credits: 1 });
    await h.db.query(`UPDATE members SET nickname = 'Ruth' WHERE id = $1`, [reader]);
    await address(reader, 'Dayton', 'OH');
    const { isbn } = await h.work('Birdie');
    const r = (await requestCopy(h.db, reader, await h.post(sender, isbn), T0)).requestId;
    const [row] = await h.db.query(`SELECT o.*, m.email_token FROM email_outbox o JOIN members m ON m.id = o.member_id WHERE template = 'request_to_answer'`);
    const msg = await email.renderRow(h.db, row);
    expect(msg.subject).toBe('Ruth would like Birdie');
    expect(msg.text).toContain('Ruth in Dayton, OH requested Birdie from your Bookshelf.');
    expect(msg.text).toContain('Happy reading,\nThe PaperBackSwap Librarian');
    expect(msg.oneClickUrl).toBeNull(); // essential: can't be turned off
    expect(msg.html).toContain('#0066CC');
    await moveRequestTo(h.db, sender, r, 'accepted', T0);
    await moveRequestTo(h.db, sender, r, 'mailed', T0);
    const [m2] = await h.db.query(`SELECT o.*, m.email_token FROM email_outbox o JOIN members m ON m.id = o.member_id WHERE template = 'book_mailed'`);
    expect((await email.renderRow(h.db, m2)).oneClickUrl).toMatch(/\/api\/email\/unsubscribe\?u=[0-9a-f-]{36}&c=swap_email$/);
  });

  it('holds everything in test mode and never emails Sample members', async () => {
    const a = await h.member('a');
    await email.sendEmail(h.db, { memberId: a, template: 'welcome' });
    await email.sendEmail(h.db, { to: 'someone@else.invalid', template: 'reminder_posted', data: { title: 'X', isbn: '9790000000001' } });
    const sent = [];
    const fakeFetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ MessageID: 'm1', ErrorCode: 0 })); };
    expect(await email.deliverOutbox(h.db, { env: {}, fetch: fakeFetch })).toMatchObject({ held: 2 });
    expect(sent).toHaveLength(0);
    // With a Postmark token, only allow-listed addresses go out; the Sample one is still held.
    await email.sendEmail(h.db, { memberId: a, template: 'welcome' });
    await email.sendEmail(h.db, { to: 'tester@pbs.invalid', template: 'reminder_posted', data: { title: 'X', isbn: '9790000000001' } });
    await email.sendEmail(h.db, { to: 'other@pbs.invalid', template: 'reminder_posted', data: { title: 'X', isbn: '9790000000001' } });
    const env = { POSTMARK_SERVER_TOKEN: 'tok', EMAIL_TEST_ALLOW: 'tester@pbs.invalid' };
    expect(await email.deliverOutbox(h.db, { env, fetch: fakeFetch })).toMatchObject({ sent: 1, held: 2 });
    expect(sent[0]).toMatchObject({ To: 'tester@pbs.invalid', Subject: 'X was just posted' });
    expect(sent[0].TextBody).toContain('[Test site');
  });

  it('respects email choices, one-click unsubscribe and the blocked list', async () => {
    const a = await h.member('a');
    const [{ email_token: token }] = await h.db.query(`SELECT email_token FROM members WHERE id = $1`, [a]);
    const res = await handleHook(new Request(`https://x.test/api/email/unsubscribe?u=${token}&c=digest_email`, { method: 'POST', body: 'List-Unsubscribe=One-Click' }), { db: h.db });
    expect(res.status).toBe(200);
    expect((await email.emailChoices(h.db, a)).choices.find((c) => c.key === 'digest_email').on).toBe(false);
    await email.sendEmail(h.db, { memberId: a, template: 'daily_digest', data: { items: ['1 book to mail'] } });
    expect(await email.deliverOutbox(h.db)).toMatchObject({ skipped: 1 });

    // A hard bounce blocks the address; essential emails are blocked too.
    const hook = await handleHook(new Request('https://x.test/api/hooks/postmark?token=pm', { method: 'POST', body: JSON.stringify({ RecordType: 'Bounce', Type: 'HardBounce', Email: 'sample-a@example.test' }) }), { db: h.db, env: { POSTMARK_WEBHOOK_TOKEN: 'pm' } });
    expect(hook.status).toBe(200);
    expect((await email.emailChoices(h.db, a)).blocked).toMatchObject({ reason: 'hard_bounce' });
    await email.sendEmail(h.db, { memberId: a, template: 'welcome' });
    expect(await email.deliverOutbox(h.db)).toMatchObject({ blocked: 1 });
    await expect(email.unblockMyEmail(h.db, a)).rejects.toEqual(err('ask_the_team'));
    const bad = await handleHook(new Request('https://x.test/api/hooks/postmark?token=nope', { method: 'POST', body: '{}' }), { db: h.db, env: { POSTMARK_WEBHOOK_TOKEN: 'pm' } });
    expect(bad.status).toBe(401);
  });

  it('marks a Postmark-suppressed address blocked', async () => {
    await email.sendEmail(h.db, { to: 'gone@pbs.invalid', template: 'reminder_posted', data: { title: 'X', isbn: '9790000000001' } });
    const fakeFetch = async () => new Response(JSON.stringify({ ErrorCode: 406, Message: 'Inactive recipient' }), { status: 422 });
    const out = await email.deliverOutbox(h.db, { env: { POSTMARK_SERVER_TOKEN: 'tok', EMAIL_LIVE: 'yes' }, fetch: fakeFetch });
    expect(out.blocked).toBe(1);
    expect((await email.blockedList(h.db))[0]).toMatchObject({ email: 'gone@pbs.invalid', reason: 'inactive' });
  });

  it('builds a Daily Digest only for members with something waiting, and reminders once', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader', { credits: 1 });
    await h.member('quiet');
    await h.db.query(`UPDATE members SET digest_email = true WHERE id = $1`, [sender]); // off until a member turns it on
    const { isbn } = await h.work('Birdie');
    const r = (await requestCopy(h.db, reader, await h.post(sender, isbn), T0)).requestId;
    expect(await email.queueDigests(h.db, new Date(T0.getTime() + 61 * 60000))).toBe(1); // a new request waits an hour
    expect(await h.lastMail(sender, 'daily_digest')).toMatchObject({ items: ['1 request to answer'] });
    await moveRequestTo(h.db, sender, r, 'accepted', new Date(T0.getTime() + 2 * 3600e3));
    expect(await email.queueNudges(h.db, days(4))).toEqual({ pleaseMail: 1, didItArrive: 0, loginReminders: 0 });
    expect(await email.queueNudges(h.db, days(4))).toEqual({ pleaseMail: 0, didItArrive: 0, loginReminders: 0 });
    await moveRequestTo(h.db, sender, r, 'mailed', days(4));
    expect(await email.queueNudges(h.db, days(4 + 12))).toEqual({ pleaseMail: 0, didItArrive: 0, loginReminders: 0 }); // not before day 14
    await h.db.query(`UPDATE members SET last_seen_at = $2 WHERE id = $1`, [reader, days(4 + 14)]);
    expect(await email.queueNudges(h.db, days(4 + 14))).toEqual({ pleaseMail: 0, didItArrive: 1, loginReminders: 0 });
  });

  it('runs daily jobs once a day', async () => {
    let n = 0;
    await email.onceToday(h.db, 'x', T0, async () => n++);
    await email.onceToday(h.db, 'x', T0, async () => n++);
    await email.onceToday(h.db, 'x', days(1), async () => n++);
    expect(n).toBe(2);
  });
});

describe('API routes', () => {
  it('needs sign-in for the Kiosk and refuses cross-site posts', async () => {
    const get = await handle(new Request('https://pbs.test/api/kiosk'), { db: h.db });
    expect(get.status).toBe(401);
    const post = await handle(new Request('https://pbs.test/api/kiosk/checkout', { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/json' }, body: '{}' }), { db: h.db });
    expect(post.status).toBe(403);
  });
});

describe('every email the site queues has a template', () => {
  it('finds no template name without a TEMPLATES entry', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { TEMPLATES } = await import('../src/server/email-templates.js');
    const dir = new URL('../src/server/', import.meta.url);
    const used = new Set();
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      for (const m of src.matchAll(/template: '([a-z_0-9]+)'/g)) used.add(m[1]);
      for (const m of src.matchAll(/email_outbox \(member_id, template, data\)[^']*'([a-z_0-9]+)'/g)) used.add(m[1]);
    }
    const sql = readdirSync(new URL('../db/migrations/', import.meta.url)).map((f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8')).join('\n');
    for (const m of sql.matchAll(/VALUES \(NEW\.[a-z_]+, (?:CASE WHEN granted THEN )?'([a-z_]+)'/g)) used.add(m[1]);
    for (const m of sql.matchAll(/ELSE '([a-z_]+)' END/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(15);
    expect([...used].filter((t) => !TEMPLATES[t])).toEqual([]);
  });
});

describe('membership refund schedule (Liese, Dec 17)', () => {
  const later = (d) => new Date(T0.getTime() + d * 86400e3 + 7200e3);
  // A member pays for a year from PBS Money (so the refund shows in the ledger), then makes `n` real requests.
  async function paidAndRequested(name, item, n, { credits = 5 } = {}) {
    const a = await h.member(name, { moneyCents: 10000, credits });
    const sender = await h.member(name + '-sender');
    const r = await kiosk.startCheckout(h.db, a, { item, payWith: 'money' }, opts);
    for (let i = 0; i < n; i++) {
      const { isbn } = await h.work(`Sample ${name} ${i}`);
      await requestCopy(h.db, a, await h.post(sender, isbn), new Date(T0.getTime() + 3600e3));
    }
    return { a, id: r.paymentId };
  }
  const row = async (id) => (await h.db.query(`SELECT status, refunded_cents FROM payments WHERE id = $1`, [id]))[0];

  it('gives all back with no credits used, half the fee with one, nothing with two', async () => {
    const staff = await h.member('staff');
    const s0 = await paidAndRequested('zero', 'standard', 0);
    await kiosk.refundPayment(h.db, staff, s0.id, 'Changed my mind', { ...opts, now: later(2) });
    expect(Number((await row(s0.id)).refunded_cents)).toBe(2500);
    expect((await h.credits(s0.a)).moneyCents).toBe(10000);

    const s1 = await paidAndRequested('one', 'standard', 1);
    const res = await kiosk.refundPayment(h.db, staff, s1.id, 'Changed my mind', { ...opts, now: later(2) });
    expect(res.refundedCents).toBe(1250);
    expect((await kiosk.paymentsForStaff(h.db, { memberId: s1.a }))[0]).toMatchObject({ refundedCents: 1250, totalCents: 2500 });
    expect((await h.credits(s1.a)).moneyCents).toBe(10000 - 2500 + 1250);

    const s2 = await paidAndRequested('two', 'standard', 2);
    await expect(kiosk.refundPayment(h.db, staff, s2.id, 'Changed my mind', { ...opts, now: later(2) })).rejects.toEqual(err('no_refund_due'));
    await kiosk.refundPayment(h.db, staff, s2.id, 'Staff exception', { ...opts, now: later(2), override: true });
    expect(Number((await row(s2.id)).refunded_cents)).toBe(2500);
    expect((await h.db.query(`SELECT note FROM staff_actions ORDER BY id DESC LIMIT 1`))[0].note).toContain('override');
  });

  it('counts a Limited member’s one request as one credit, not two', async () => {
    const staff = await h.member('staff');
    const l = await paidAndRequested('lim', 'limited', 1);
    const res = await kiosk.refundPayment(h.db, staff, l.id, 'Changed my mind', { ...opts, now: later(1) });
    expect(res.refundedCents).toBe(Math.round(MEMBERSHIPS.limited.price * 100 / 2));
  });

  it('counts an audiobook as two credits, and ignores requests closed from before paying', async () => {
    const staff = await h.member('staff');
    const a = await h.member('book', { moneyCents: 10000, credits: 5 });
    const sender = await h.member('sender2');
    const { isbn } = await h.work('Sample Audio', 'audio_cd');
    await requestCopy(h.db, a, await h.post(sender, isbn), new Date(T0.getTime() - 3600e3));
    await h.db.query(`UPDATE ledger_entries SET created_at = $2 WHERE member_id = $1 AND reason = 'request_hold'`, [a, new Date(T0.getTime() - 3600e3)]);
    const r = await kiosk.startCheckout(h.db, a, { item: 'standard', payWith: 'money' }, opts);
    const { isbn: i2 } = await h.work('Sample Plain');
    await requestCopy(h.db, a, await h.post(sender, i2), new Date(T0.getTime() + 3600e3));
    await h.db.query(`UPDATE ledger_entries SET created_at = $2 WHERE member_id = $1 AND reason = 'request_hold' AND created_at > $2`, [a, new Date(T0.getTime() + 3600e3)]);
    const res = await kiosk.refundPayment(h.db, staff, r.paymentId, 'x y z', { ...opts, now: later(1) });
    expect(res.refundedCents).toBe(1250); // only the request made after paying counts

    const b = await h.member('book2', { moneyCents: 10000, credits: 5 });
    const r2 = await kiosk.startCheckout(h.db, b, { item: 'standard', payWith: 'money' }, opts);
    const { isbn: i3 } = await h.work('Sample Audio 2', 'audio_cd');
    await requestCopy(h.db, b, await h.post(sender, i3), new Date(T0.getTime() + 3600e3));
    await expect(kiosk.refundPayment(h.db, staff, r2.paymentId, 'x y z', { ...opts, now: later(1) })).rejects.toEqual(err('no_refund_due')); // 2 credits
  });

  it('refunds nothing after 7 days unless staff override', async () => {
    const staff = await h.member('staff');
    const z = await paidAndRequested('late', 'standard', 0);
    await expect(kiosk.refundPayment(h.db, staff, z.id, 'Too late', { ...opts, now: later(8) })).rejects.toEqual(err('no_refund_due'));
  });

  it('takes back unspent Free Swaps when a Limited year is refunded', async () => {
    const staff = await h.member('staff');
    const a = await h.member('a', { level: 'alacarte', moneyCents: 10000 });
    const r = await kiosk.startCheckout(h.db, a, { item: 'limited', payWith: 'money' }, opts);
    expect((await h.credits(a)).freeSwaps).toBe(30);
    await kiosk.refundPayment(h.db, staff, r.paymentId, 'Changed my mind', { ...opts, now: later(1) });
    expect((await h.credits(a)).freeSwaps).toBe(0);
  });
});
