// The Kiosk: memberships, Book Credits, PBS Money, Box-O-Books, Book Journal and gift certificates.
// Paid by card (Stripe Checkout, test mode; a stand-in test card page when no key is set) or from
// PBS Money. Every payment is a `payments` row; what it buys is written once, pointing back to it
// (ledger entry with external_ref 'payment:<id>', a memberships or subscriptions row, or a gift certificate).

import { ClubError, one, num } from './db.js';
import { balances, membershipOf } from './club.js';
import { MEMBERSHIPS, PRICES, creditPrice, membershipRefundShare } from '../lib/rules.js';
import { stripe, stripeMode } from './providers.js';
import { sendEmail, siteOf } from './email.js';
import { paymentLine, GIFT_LABEL, KIOSK_FEE_CENTS } from './email-templates.js';

const day = (d) => (d ? (typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10)) : null);
const addDays = (dayStr, n) => { const x = new Date(dayStr + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return day(x); };
const addYear = (dayStr) => { const x = new Date(dayStr + 'T12:00:00Z'); x.setUTCFullYear(x.getUTCFullYear() + 1); x.setUTCDate(x.getUTCDate() - 1); return day(x); };
const parse = (d) => (typeof d === 'string' ? JSON.parse(d) : d || {});
const clean = (s, max) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

export const GIFTS = {
  credits_5: { label: GIFT_LABEL.credits_5, cents: 2425 },
  credits_10: { label: GIFT_LABEL.credits_10, cents: 4850 },
  limited_year: { label: GIFT_LABEL.limited_year, cents: MEMBERSHIPS.limited.price * 100 },
  standard_year: { label: GIFT_LABEL.standard_year, cents: MEMBERSHIPS.standard.price * 100 },
  money: { label: GIFT_LABEL.money, cents: null }, // $5 to $100 in whole dollars; card only, never paid from PBS Money (Liese, Dec 17)
};
const MONEY_MIN = 500, MONEY_MAX = 10000;
const wholeDollars = (c) => Number.isInteger(c) && c >= MONEY_MIN && c <= MONEY_MAX && c % 100 === 0;
const GIFT_MONEY = [1000, 2500, 5000, 10000]; // the amounts the Gift page offers

/** Credits bought this calendar month (paid, or started in the last hour). */
export async function creditsBoughtThisMonth(q, memberId, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const r = one(await q.query(
    `SELECT coalesce(sum(quantity), 0)::int AS n FROM payments WHERE member_id = $1 AND item = 'credits' AND created_at >= $2
       AND (status = 'paid' OR (status = 'pending' AND created_at > $3))`, [memberId, start, new Date(now.getTime() - 3600e3)]));
  return r.n;
}

/** The membership row in force today, and any that starts after it. */
async function membershipRows(q, memberId, now) {
  const today = day(now);
  const current = one(await q.query(`SELECT * FROM memberships WHERE member_id = $1 AND starts_on <= $2 AND (ends_on IS NULL OR ends_on >= $2) ORDER BY starts_on DESC LIMIT 1`, [memberId, today]));
  const next = one(await q.query(`SELECT * FROM memberships WHERE member_id = $1 AND starts_on > $2 ORDER BY starts_on LIMIT 1`, [memberId, today]));
  return { current, next };
}

/** What an item costs. Throws a ClubError the Kiosk page can explain. */
export async function priceFor(q, memberId, body, now = new Date()) {
  const item = String(body.item || '');
  const level = await membershipOf(q, memberId, now);
  switch (item) {
    case 'standard': case 'limited':
      return { item, quantity: 1, priceCents: MEMBERSHIPS[item].price * 100, details: {} };
    case 'upgrade':
      if (level !== 'limited') throw new ClubError('upgrade_needs_limited');
      return { item, quantity: 1, priceCents: Math.round(PRICES.limitedToStandardUpgrade * 100), details: {} };
    case 'credits': {
      const n = Number(body.quantity);
      const dollars = creditPrice(n, await creditsBoughtThisMonth(q, memberId, now));
      if (dollars === null) throw new ClubError('credit_limit');
      return { item, quantity: n, priceCents: Math.round(dollars * 100), details: {} };
    }
    case 'money': {
      const c = Number(body.amountCents);
      if (!wholeDollars(c)) throw new ClubError('bad_amount');
      return { item, quantity: 1, priceCents: c, details: {} };
    }
    case 'box_o_books': case 'book_journal':
      return { item, quantity: 1, priceCents: Math.round(PRICES.boxOBooksYear * 100), details: {} };
    case 'gift': {
      const g = body.gift || {};
      const kind = String(g.kind || '');
      if (!GIFTS[kind]) throw new ClubError('bad_request');
      const moneyCents = kind === 'money' ? Number(g.moneyCents) : null;
      if (kind === 'money' && !(wholeDollars(moneyCents) && GIFT_MONEY.includes(moneyCents))) throw new ClubError('bad_amount');
      const toEmail = clean(g.toEmail, 200).toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toEmail)) throw new ClubError('bad_email');
      const fromName = clean(g.fromName, 60);
      if (fromName.length < 1) throw new ClubError('name_needed');
      return { item, quantity: 1, priceCents: kind === 'money' ? moneyCents : GIFTS[kind].cents, details: { kind, moneyCents, toEmail, toName: clean(g.toName, 60) || null, fromName, note: clean(g.note, 500) || null } };
    }
    default: throw new ClubError('bad_request');
  }
}

/**
 * Start a purchase. Paying from PBS Money completes at once; by card it returns { redirect } to
 * Stripe Checkout (test mode) or to the stand-in test card page.
 */
export async function startCheckout(db, memberId, body, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() } = {}) {
  const payWith = body.payWith === 'money' ? 'pbs_money' : 'card';
  const p = await priceFor(db, memberId, body, now);
  if (payWith === 'pbs_money' && p.item === 'money') throw new ClubError('bad_request');
  // PBS Money gift certificates are bought by card only: PBS Money can't buy PBS Money (Liese, Dec 17).
  if (payWith === 'pbs_money' && p.item === 'gift' && p.details?.kind === 'money') throw new ClubError('bad_request');
  // The 50¢ Kiosk fee is on every purchase, whatever is in the cart, unless it's paid from PBS Money (Liese, Dec 17).
  const fee = payWith === 'pbs_money' ? 0 : KIOSK_FEE_CENTS;
  const total = p.priceCents + fee;

  if (payWith === 'pbs_money') {
    const out = await db.tx(async (t) => {
      const m = one(await t.query(`SELECT id, email FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [memberId]));
      if (!m) throw new ClubError('not_a_member', 403);
      const again = await priceFor(t, memberId, body, now); // limits re-checked under the lock
      if ((await balances(t, memberId)).moneyCents < total) throw new ClubError('not_enough_money_kiosk');
      const pay = one(await t.query(
        `INSERT INTO payments (member_id, item, quantity, price_cents, fee_cents, total_cents, details, method, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pbs_money', $8) RETURNING id`,
        [memberId, again.item, again.quantity, again.priceCents, fee, total, JSON.stringify(again.details), now]));
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'kiosk_purchase', $3)`,
        [memberId, -total, `payment:${pay.id}:paid`]);
      return markPaidIn(t, num(pay.id), { now });
    });
    return { paid: true, paymentId: out.paymentId };
  }

  const mode = stripeMode(env);
  if (!['stand-in', 'stripe-test', 'stripe-live'].includes(mode)) throw new ClubError('payments_off', 503);
  const pay = one(await db.query(
    `INSERT INTO payments (member_id, item, quantity, price_cents, fee_cents, total_cents, details, method, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [memberId, p.item, p.quantity, p.priceCents, fee, total, JSON.stringify(p.details), mode === 'stand-in' ? 'test_card' : 'card', now]));
  const id = num(pay.id);
  if (mode === 'stand-in') return { paymentId: id, redirect: `/test-checkout/?p=${id}` };

  const m = one(await db.query(`SELECT email FROM members WHERE id = $1`, [memberId]));
  const site = siteOf(env);
  const session = await stripe(env, fetchFn).createCheckout({
    paymentId: id, name: `${paymentLine({ ...p, price_cents: p.priceCents })} + ${money(fee)} Kiosk fee`, amountCents: total,
    email: m.email.endsWith('@example.test') ? undefined : m.email,
    successUrl: `${site}/${p.item === 'gift' ? 'gift' : 'kiosk'}/?paid=${id}`, cancelUrl: `${site}/${p.item === 'gift' ? 'gift' : 'kiosk'}/?canceled=${id}`,
  });
  await db.query(`UPDATE payments SET provider_ref = $2 WHERE id = $1`, [id, session.id]);
  return { paymentId: id, redirect: session.url };
}
const money = (c) => `$${(c / 100).toFixed(2)}`;

/** Marks a payment paid and gives the member what they bought. Idempotent: the second call does nothing. */
export async function markPaid(db, paymentId, { providerPayment = null, now = new Date() } = {}) {
  return db.tx((t) => markPaidIn(t, paymentId, { providerPayment, now }));
}

async function markPaidIn(t, paymentId, { providerPayment = null, now }) {
  const p = one(await t.query(
    `UPDATE payments SET status = 'paid', paid_at = $2, provider_payment = coalesce($3, provider_payment)
     WHERE id = $1 AND status = 'pending' RETURNING *`, [paymentId, now, providerPayment]));
  if (!p) return { paymentId, already: true };
  const details = parse(p.details);
  const memberId = num(p.member_id);
  const ref = `payment:${p.id}`;
  let giftCode = null;
  switch (p.item) {
    case 'credits':
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'credit', $2, 'purchase', $3)`, [memberId, p.quantity, ref]);
      break;
    case 'money':
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'money_top_up', $3)`, [memberId, p.price_cents, ref]);
      break;
    case 'standard': case 'limited':
      await addMembership(t, memberId, p.item, { now, paymentId: num(p.id), source: 'kiosk' });
      break;
    case 'upgrade': {
      const { current } = await membershipRows(t, memberId, now);
      if (!current || current.level !== 'limited') {
        // Their Limited year ended between paying and the payment clearing: give a Standard year instead of nothing.
        await addMembership(t, memberId, 'standard', { now, paymentId: num(p.id), source: 'kiosk' });
      } else {
        await t.query(`UPDATE memberships SET level = 'standard' WHERE id = $1`, [current.id]);
        await t.query(`UPDATE payments SET details = details || $2::jsonb WHERE id = $1`, [p.id, JSON.stringify({ upgradedMembershipId: num(current.id) })]);
        await restoreParkedWishes(t, memberId, 'standard', now);
      }
      break;
    }
    case 'box_o_books': case 'book_journal': {
      const last = one(await t.query(`SELECT max(ends_on) AS e FROM subscriptions WHERE member_id = $1 AND service = $2 AND ends_on >= $3`, [memberId, p.item, day(now)]));
      const start = last?.e ? addDays(day(last.e), 1) : day(now);
      await t.query(`INSERT INTO subscriptions (member_id, service, starts_on, ends_on, source, payment_id) VALUES ($1, $2, $3, $4, 'kiosk', $5)`, [memberId, p.item, start, addYear(start), p.id]);
      break;
    }
    case 'gift': {
      giftCode = newGiftCode();
      const g = one(await t.query(
        `INSERT INTO gift_certificates (payment_id, kind, money_cents, code_hash, code_last4, from_name, to_name, to_email, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [p.id, details.kind, details.moneyCents, await sha256(normalizeCode(giftCode)), giftCode.slice(-4), details.fromName, details.toName, details.toEmail, details.note, now]));
      await sendEmail(t, { to: details.toEmail, template: 'gift_certificate', data: { giftId: num(g.id), code: giftCode } });
      break;
    }
    default: throw new Error(`unknown item ${p.item}`);
  }
  await sendEmail(t, { memberId, template: 'receipt', data: { paymentId: num(p.id), ...(giftCode ? { code: giftCode } : {}) } });
  return { paymentId: num(p.id), paid: true };
}

/** The day this member's Free Swaps from a Limited year run out, or null (none, or from an imported year that doesn't expire). */
export async function freeSwapsExpireOn(q, memberId, now = new Date()) {
  const r = one(await q.query(
    `SELECT min(ends_on) AS e FROM memberships WHERE member_id = $1 AND free_swaps_granted > 0 AND free_swaps_expired_at IS NULL AND ends_on >= $2`, [memberId, day(now)]));
  return r?.e ? day(r.e) : null;
}

/** Adds a year of membership, starting the day after any current or queued one ends. */
export async function addMembership(t, memberId, level, { now = new Date(), paymentId = null, source = 'kiosk' } = {}) {
  const last = one(await t.query(`SELECT max(ends_on) AS e FROM memberships WHERE member_id = $1 AND ends_on >= $2`, [memberId, day(now)]));
  const start = last?.e ? addDays(day(last.e), 1) : day(now);
  const ends = addYear(start);
  // A Limited year carries its 30 Free Swaps, which expire when the year ends (free_swaps_granted, see expireFreeSwaps).
  await t.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on, payment_id, source, free_swaps_granted) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [memberId, level, start, ends, paymentId, source, level === 'limited' ? MEMBERSHIPS.limited.freeRequests : 0]);
  if (start === day(now)) await restoreParkedWishes(t, memberId, level, now);
  // Each Limited year comes with 30 Free Swaps, given when it's bought (renewing early too). Unused ones
  // expire when that year ends, and renewing gives 30 more (Liese, Dec 17).
  if (level === 'limited') {
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'free_swap', $2, 'membership_free_swaps', $3)`,
      [memberId, MEMBERSHIPS.limited.freeRequests, paymentId ? `payment:${paymentId}:free_swaps` : null]);
  }
  return { level, startsOn: start, endsOn: ends };
}

// ---------- Smaller memberships and the Wish List (docs/questions.md #8, sourced) ----------
// Standard to Limited: the oldest 200 wishes stay and the newest move to the Reminder List.
// Expiring to A la Carte: the oldest 100 stay. Renewing within 14 days puts them back in their place.

const RESTORE_DAYS = 14;

export async function restoreParkedWishes(t, memberId, level, now = new Date()) {
  const limit = MEMBERSHIPS[level].wishLimit;
  const have = one(await t.query(`SELECT count(*)::int AS n FROM wishes WHERE member_id = $1`, [memberId])).n;
  const room = Math.max(0, limit - have);
  if (!room) return 0;
  const back = await t.query(
    `DELETE FROM parked_wishes WHERE (member_id, work_id) IN (
       SELECT member_id, work_id FROM parked_wishes WHERE member_id = $1 AND parked_at >= $2 ORDER BY added_at LIMIT $3)
     RETURNING work_id, added_at, auto_request`, [memberId, new Date(now.getTime() - RESTORE_DAYS * 86400e3), room]);
  for (const w of back) {
    await t.query(`INSERT INTO wishes (member_id, work_id, added_at, auto_request) VALUES ($1, $2, $3, $4)
                   ON CONFLICT (member_id, work_id) DO UPDATE SET added_at = least(wishes.added_at, EXCLUDED.added_at)`, [memberId, w.work_id, w.added_at, w.auto_request]);
    await t.query(`DELETE FROM member_lists WHERE member_id = $1 AND work_id = $2 AND list = 'reminder'`, [memberId, w.work_id]);
  }
  return back.length;
}

/** Daily: move wishes over the limit to the Reminder List. Returns { memberId: count }. */
export async function trimWishes(db, now = new Date()) {
  const today = day(now);
  const rows = await db.query(
    `SELECT w.member_id, count(*)::int AS n,
            coalesce((SELECT level::text FROM memberships s WHERE s.member_id = w.member_id AND s.starts_on <= $1 AND (s.ends_on IS NULL OR s.ends_on >= $1) ORDER BY starts_on DESC LIMIT 1), 'alacarte') AS level
     FROM wishes w JOIN members m ON m.id = w.member_id WHERE m.status = 'active' GROUP BY w.member_id`, [today]);
  const moved = {};
  for (const r of rows) {
    const limit = MEMBERSHIPS[r.level].wishLimit;
    if (r.n <= limit) continue;
    const n = await db.tx(async (t) => {
      const gone = await t.query(
        `DELETE FROM wishes WHERE id IN (SELECT id FROM wishes WHERE member_id = $1 ORDER BY added_at DESC, id DESC LIMIT $2)
         RETURNING work_id, added_at, auto_request`, [r.member_id, r.n - limit]);
      for (const w of gone) {
        await t.query(`INSERT INTO parked_wishes (member_id, work_id, added_at, auto_request, parked_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`, [r.member_id, w.work_id, w.added_at, w.auto_request, now]);
        await t.query(`INSERT INTO member_lists (member_id, work_id, list) VALUES ($1, $2, 'reminder') ON CONFLICT DO NOTHING`, [r.member_id, w.work_id]);
      }
      return gone.length;
    });
    moved[num(r.member_id)] = { count: n, limit };
  }
  return moved;
}

/** Daily: renewal reminders 30 and 7 days ahead, "your membership has ended", and wish trimming. */
export async function membershipDaily(db, now = new Date()) {
  const today = day(now);
  const out = { renew30: 0, renew7: 0, ended: 0, trimmed: 0 };
  // Only the last membership in a row gets a reminder: a renewal already queued means nothing to say.
  const ending = await db.query(
    `SELECT s.id, s.member_id, s.ends_on FROM memberships s JOIN members m ON m.id = s.member_id
     WHERE m.status = 'active' AND s.ends_on BETWEEN $1 AND $2
       AND NOT EXISTS (SELECT 1 FROM memberships n WHERE n.member_id = s.member_id AND n.starts_on > s.starts_on)`, [today, addDays(today, 30)]);
  for (const s of ending) {
    const daysLeft = Math.round((new Date(day(s.ends_on) + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / 86400e3);
    const kind = daysLeft <= 7 ? 'renew_7' : 'renew_30';
    const got = await db.query(`INSERT INTO membership_notices (membership_id, kind) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING kind`, [s.id, kind]);
    if (!got.length) continue;
    await sendEmail(db, { memberId: num(s.member_id), template: kind, data: { membershipId: num(s.id) } });
    out[kind === 'renew_7' ? 'renew7' : 'renew30']++;
  }
  out.freeSwapsExpired = await expireFreeSwaps(db, now);
  const trimmed = await trimWishes(db, now);
  out.trimmed = Object.keys(trimmed).length;
  // Ended in the last 3 days (so an import of old history doesn't send anything) with nothing after it.
  const ended = await db.query(
    `SELECT s.id, s.member_id FROM memberships s JOIN members m ON m.id = s.member_id
     WHERE m.status = 'active' AND s.ends_on < $1 AND s.ends_on >= $2
       AND NOT EXISTS (SELECT 1 FROM memberships n WHERE n.member_id = s.member_id AND (n.ends_on IS NULL OR n.ends_on >= $1))`, [today, addDays(today, -3)]);
  const told = new Set();
  for (const s of ended) {
    const got = await db.query(`INSERT INTO membership_notices (membership_id, kind) VALUES ($1, 'ended') ON CONFLICT DO NOTHING RETURNING kind`, [s.id]);
    if (!got.length) continue;
    const mid = num(s.member_id);
    told.add(mid);
    await sendEmail(db, { memberId: mid, template: 'membership_ended', data: { membershipId: num(s.id), parked: trimmed[mid]?.count || 0 } });
    out.ended++;
  }
  for (const [mid, t] of Object.entries(trimmed)) {
    if (!told.has(Number(mid))) await sendEmail(db, { memberId: Number(mid), template: 'wishes_parked', data: t });
  }
  await db.query(`DELETE FROM parked_wishes WHERE parked_at < $1`, [new Date(now.getTime() - RESTORE_DAYS * 86400e3)]);
  return out;
}

/**
 * A Limited year's Free Swaps end with the year (Liese, Dec 17). When a year that carried a grant is over,
 * take back what is left of its 30: the grant minus the Free Swaps used since the year began, and never
 * more than the balance. Once per membership (the ledger reference is unique). Imported years carry no
 * grant, so they never expire here. Returns how many Free Swaps were taken back.
 */
export async function expireFreeSwaps(db, now = new Date()) {
  const today = day(now);
  const due = await db.query(
    `SELECT s.id, s.member_id, s.starts_on, s.ends_on, s.free_swaps_granted FROM memberships s
     WHERE s.free_swaps_granted > 0 AND s.free_swaps_expired_at IS NULL AND s.ends_on < $1 ORDER BY s.ends_on LIMIT 500`, [today]);
  let total = 0;
  for (const s of due) {
    total += await db.tx(async (t) => {
      const mine = one(await t.query(`UPDATE memberships SET free_swaps_expired_at = $2 WHERE id = $1 AND free_swaps_expired_at IS NULL RETURNING id`, [s.id, now]));
      if (!mine) return 0;
      const used = one(await t.query(
        `SELECT coalesce(sum(-amount) FILTER (WHERE reason = 'free_swap_used'), 0) - coalesce(sum(amount) FILTER (WHERE reason = 'free_swap_returned'), 0) AS n
         FROM ledger_entries WHERE member_id = $1 AND kind = 'free_swap' AND created_at >= $2::date AND created_at < ($3::date + 1)`, [s.member_id, day(s.starts_on), day(s.ends_on)]));
      const unspent = Math.max(0, s.free_swaps_granted - Math.max(0, Number(used.n)));
      const left = Math.min(unspent, (await balances(t, num(s.member_id))).freeSwaps);
      if (left <= 0) return 0;
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'free_swap', $2, 'free_swaps_expired', $3)`, [s.member_id, -left, `membership:${s.id}:free_swaps_expired`]);
      await sendEmail(t, { memberId: num(s.member_id), template: 'free_swaps_expired', data: { count: left } });
      return left;
    });
  }
  return total;
}

// ---------- Gift certificates ----------

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
export function newGiftCode() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  const s = [...b].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  return `PBS-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
export const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PBS/, '');
async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Redeem a gift certificate onto the signed-in member's Member Card. 10 tries an hour. */
export async function redeemGift(db, memberId, code, now = new Date()) {
  const tries = one(await db.query(`SELECT count(*)::int AS n FROM gift_redeem_tries WHERE member_id = $1 AND tried_at > $2`, [memberId, new Date(now.getTime() - 3600e3)])).n;
  if (tries >= 10) throw new ClubError('too_many_tries', 429);
  const norm = normalizeCode(code);
  if (norm.length !== 12) throw new ClubError('bad_gift_code');
  const hash = await sha256(norm);
  await db.query(`INSERT INTO gift_redeem_tries (member_id, tried_at) VALUES ($1, $2)`, [memberId, now]);
  return db.tx(async (t) => {
    const g = one(await t.query(`SELECT * FROM gift_certificates WHERE code_hash = $1 FOR UPDATE`, [hash]));
    if (!g || g.status === 'void') throw new ClubError('bad_gift_code');
    if (g.status === 'redeemed') throw new ClubError('gift_used', 409);
    const ref = `gift:${g.id}`;
    let gave;
    if (g.kind === 'credits_5' || g.kind === 'credits_10') {
      const n = g.kind === 'credits_5' ? 5 : 10;
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'credit', $2, 'gift_certificate', $3)`, [memberId, n, ref]);
      gave = `${n} Book Credits`;
    } else if (g.kind === 'money') {
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'gift_certificate', $3)`, [memberId, g.money_cents, ref]);
      gave = `${money(g.money_cents)} of PBS Money`;
    } else {
      const level = g.kind === 'standard_year' ? 'standard' : 'limited';
      const m = await addMembership(t, memberId, level, { now, source: 'gift' });
      gave = `A year of ${MEMBERSHIPS[level].label} membership, from ${m.startsOn} to ${m.endsOn}`;
    }
    await t.query(`UPDATE gift_certificates SET status = 'redeemed', redeemed_by = $2, redeemed_at = $3 WHERE id = $1`, [g.id, memberId, now]);
    return { redeemed: true, gave, from: g.from_name };
  });
}

// ---------- What the member sees ----------

const publicPayment = (p) => ({
  id: num(p.id), item: p.item, what: paymentLine({ ...p, details: parse(p.details) }), quantity: p.quantity,
  priceCents: p.price_cents, feeCents: p.fee_cents, totalCents: p.total_cents, method: p.method, status: p.status,
  createdAt: p.created_at, paidAt: p.paid_at, refundedAt: p.refunded_at, refundedCents: p.refunded_cents == null ? null : Number(p.refunded_cents),
  giftTo: p.item === 'gift' ? (parse(p.details).toName || parse(p.details).toEmail) : undefined,
});

export async function kioskInfo(db, memberId, { env = {}, now = new Date() } = {}) {
  const level = await membershipOf(db, memberId, now);
  const { current, next } = await membershipRows(db, memberId, now);
  const bought = await creditsBoughtThisMonth(db, memberId, now);
  const subs = await db.query(`SELECT service, max(ends_on) AS ends FROM subscriptions WHERE member_id = $1 AND ends_on >= $2 GROUP BY service`, [memberId, day(now)]);
  const pays = await db.query(`SELECT * FROM payments WHERE member_id = $1 AND status <> 'canceled' AND (status <> 'pending' OR created_at > $2) ORDER BY id DESC LIMIT 25`, [memberId, new Date(now.getTime() - 86400e3)]);
  const parked = one(await db.query(`SELECT count(*)::int AS n FROM parked_wishes WHERE member_id = $1`, [memberId])).n;
  const gifts = await db.query(
    `SELECT g.kind, g.money_cents, g.to_name, g.to_email, g.code_last4, g.status, g.created_at, g.redeemed_at FROM gift_certificates g
     JOIN payments p ON p.id = g.payment_id WHERE p.member_id = $1 ORDER BY g.id DESC LIMIT 25`, [memberId]);
  return {
    level,
    membership: current ? { level: current.level, endsOn: day(current.ends_on) } : null,
    freeSwapsExpireOn: await freeSwapsExpireOn(db, memberId, now),
    queued: next ? { level: next.level, startsOn: day(next.starts_on), endsOn: day(next.ends_on) } : null,
    creditsThisMonth: bought, creditsLeftThisMonth: Math.max(0, PRICES.creditMonthlyMax - bought),
    services: Object.fromEntries(subs.map((s) => [s.service, day(s.ends)])),
    balances: await balances(db, memberId),
    parkedWishes: parked,
    feeCents: KIOSK_FEE_CENTS,
    payWithCard: stripeMode(env),
    receipts: pays.map(publicPayment),
    gifts: gifts.map((g) => ({ what: g.kind === 'money' ? `$${(g.money_cents / 100).toFixed(2)} of PBS Money` : GIFT_LABEL[g.kind], toName: g.to_name, toEmail: g.to_email, last4: g.code_last4, status: g.status, createdAt: g.created_at, redeemedAt: g.redeemed_at })),
  };
}

/** One of the member's own payments. Checks Stripe directly if the webhook hasn't arrived yet. */
export async function paymentFor(db, memberId, paymentId, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() } = {}) {
  let p = one(await db.query(`SELECT * FROM payments WHERE id = $1 AND member_id = $2`, [paymentId, memberId]));
  if (!p) throw new ClubError('not_found', 404);
  if (p.status === 'pending' && p.method === 'card' && p.provider_ref) {
    try {
      const s = await stripe(env, fetchFn).getCheckout(p.provider_ref);
      if (s.payment_status === 'paid') {
        await markPaid(db, num(p.id), { providerPayment: s.payment_intent, now });
        p = one(await db.query(`SELECT * FROM payments WHERE id = $1`, [paymentId]));
      }
    } catch (e) { console.error(e); }
  }
  return publicPayment(p);
}

/** Stand-in test card: only when no Stripe key is set. Nothing is charged. */
export async function testPay(db, memberId, paymentId, { env = {}, now = new Date() } = {}) {
  if (stripeMode(env) !== 'stand-in') throw new ClubError('bad_request');
  const p = one(await db.query(`SELECT id FROM payments WHERE id = $1 AND member_id = $2 AND method = 'test_card' AND status = 'pending'`, [paymentId, memberId]));
  if (!p) throw new ClubError('not_found', 404);
  return markPaid(db, paymentId, { now });
}

export async function cancelPayment(db, memberId, paymentId) {
  const r = await db.query(`UPDATE payments SET status = 'canceled' WHERE id = $1 AND member_id = $2 AND status = 'pending' RETURNING id`, [paymentId, memberId]);
  return { canceled: r.length > 0 };
}

/** Stripe webhook: checkout.session.completed (and async success) marks the payment paid. */
export async function stripeEvent(db, event, now = new Date()) {
  const s = event?.data?.object;
  if (['checkout.session.expired', 'checkout.session.async_payment_failed'].includes(event?.type)) {
    const r = await db.query(`UPDATE payments SET status = 'canceled' WHERE provider_ref = $1 AND status = 'pending' RETURNING id`, [s?.id]);
    return { canceled: r.length > 0 };
  }
  // The card's fingerprint (not its number), for spotting one person behind several new accounts.
  if (event?.type === 'charge.succeeded') {
    const fp = s?.payment_method_details?.card?.fingerprint;
    if (!fp || !s.payment_intent) return { ignored: true };
    await db.query(`INSERT INTO stripe_cards (payment_intent, card_fingerprint) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [String(s.payment_intent).slice(0, 100), String(fp).slice(0, 100)]);
    return { card: true };
  }
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event?.type)) return { ignored: true };
  if (s?.payment_status !== 'paid') return { waiting: true };
  const p = one(await db.query(`SELECT id, total_cents FROM payments WHERE provider_ref = $1`, [s.id]));
  if (!p) return { unknown: true };
  // Only what we asked for counts: tax may be added on top, but the amount before tax must match.
  if (s.amount_subtotal != null && Number(s.amount_subtotal) !== Number(p.total_cents)) {
    console.error(`Stripe amount mismatch for payment ${p.id}: ${s.amount_subtotal} vs ${p.total_cents}`);
    return { mismatch: true };
  }
  return markPaid(db, num(p.id), { providerPayment: s.payment_intent, now });
}

// ---------- Staff: payments and refunds ----------

export async function paymentsForStaff(db, { memberId = null, limit = 50 } = {}) {
  const rows = await db.query(
    `SELECT p.*, m.email, coalesce(m.nickname, m.first_name) AS who FROM payments p JOIN members m ON m.id = p.member_id
     WHERE ($1::bigint IS NULL OR p.member_id = $1) ORDER BY p.id DESC LIMIT $2`, [memberId, Math.min(Number(limit) || 50, 200)]);
  return rows.map((p) => ({ ...publicPayment(p), memberId: num(p.member_id), who: p.who, email: p.email, refundNote: p.refund_note }));
}

/** Refund a paid Kiosk payment and take back what it bought. Logged on the Staff Desk. */
export async function refundPayment(db, staffId, paymentId, note, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date(), override = false } = {}) {
  const n = String(note || '').trim().slice(0, 500);
  if (n.length < 3) throw new ClubError('note_needed');
  const p = one(await db.query(`SELECT * FROM payments WHERE id = $1`, [paymentId]));
  if (!p) throw new ClubError('not_found', 404);
  if (p.status !== 'paid') throw new ClubError('bad_status', 409);
  const memberId = num(p.member_id);
  const details = parse(p.details);
  const today = day(now);
  // Memberships follow the refund schedule (Liese, Dec 17) unless staff override it with a note.
  let share = 1;
  if ((p.item === 'standard' || p.item === 'limited') && !override) {
    const paidAt = new Date(p.paid_at || p.created_at || now);
    // Book Credits used since paying: credits held for requests opened since then, less what came back for those same requests.
    const used = Math.max(0, Number(one(await db.query(
      `SELECT coalesce(sum(-h.amount), 0) - coalesce(sum((SELECT coalesce(sum(r.amount), 0) FROM ledger_entries r
                WHERE r.request_id = h.request_id AND r.member_id = h.member_id AND r.kind = 'credit' AND r.reason = 'request_return')), 0) AS n
         FROM ledger_entries h WHERE h.member_id = $1 AND h.kind = 'credit' AND h.reason = 'request_hold' AND h.created_at >= $2`, [memberId, paidAt])).n));
    share = membershipRefundShare((now - paidAt) / 86400000, used);
    if (share === 0) throw new ClubError('no_refund_due', 409);
  }

  let back = 0;
  await db.tx(async (t) => {
    const again = one(await t.query(`SELECT status FROM payments WHERE id = $1 FOR UPDATE`, [paymentId]));
    if (again.status !== 'paid') throw new ClubError('bad_status', 409);
    const b = await balances(t, memberId);
    const ref = `payment:${p.id}:refund`;
    if (p.item === 'credits') {
      if (b.credits < p.quantity) throw new ClubError('already_spent', 409);
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'credit', $2, 'refund', $3)`, [memberId, -p.quantity, ref]);
    } else if (p.item === 'money') {
      if (b.moneyCents < p.price_cents) throw new ClubError('already_spent', 409);
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'refund', $3)`, [memberId, -p.price_cents, ref]);
    } else if (p.item === 'standard' || p.item === 'limited') {
      const m = one(await t.query(`SELECT id, starts_on FROM memberships WHERE payment_id = $1`, [p.id]));
      if (m && day(m.starts_on) >= today) await t.query(`DELETE FROM memberships WHERE id = $1`, [m.id]);
      else if (m) await t.query(`UPDATE memberships SET ends_on = greatest($2::date, starts_on + 1), free_swaps_expired_at = coalesce(free_swaps_expired_at, $3) WHERE id = $1`, [m.id, today, now]); // the refund took the Free Swaps back itself: don't expire them again
      if (p.item === 'limited') {
        // Take back up to the 30 Free Swaps that came with the year (only what is still unspent).
        const left = Math.max(0, Math.min(MEMBERSHIPS.limited.freeRequests, b.freeSwaps));
        if (left) await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'free_swap', $2, 'refund', $3)`, [memberId, -left, `payment:${p.id}:free_swaps_back`]);
      }
    } else if (p.item === 'upgrade') {
      if (details.upgradedMembershipId) await t.query(`UPDATE memberships SET level = 'limited' WHERE id = $1`, [details.upgradedMembershipId]);
      else {
        const m = one(await t.query(`SELECT id, starts_on FROM memberships WHERE payment_id = $1`, [p.id]));
        if (m) await t.query(`DELETE FROM memberships WHERE id = $1`, [m.id]);
      }
    } else if (p.item === 'box_o_books' || p.item === 'book_journal') {
      const s = one(await t.query(`SELECT id, starts_on FROM subscriptions WHERE payment_id = $1`, [p.id]));
      if (s && day(s.starts_on) >= today) await t.query(`DELETE FROM subscriptions WHERE id = $1`, [s.id]);
      else if (s) await t.query(`UPDATE subscriptions SET ends_on = greatest($2::date, starts_on + 1) WHERE id = $1`, [s.id, today]);
    } else if (p.item === 'gift') {
      const g = one(await t.query(`UPDATE gift_certificates SET status = 'void' WHERE payment_id = $1 AND status = 'active' RETURNING id`, [p.id]));
      if (!g) throw new ClubError('gift_used', 409);
    }
    // Full refunds give back everything paid; a part refund gives back that share of the yearly fee only.
    back = share === 1 ? p.total_cents : Math.round(p.price_cents * share);
    if (p.method === 'pbs_money') {
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'kiosk_refund', $3)`, [memberId, back, `payment:${p.id}:repaid`]);
    } else if (p.method === 'card') {
      if (!p.provider_payment) throw new ClubError('no_card_payment', 409);
      // Inside the transaction on purpose: if Stripe says no, nothing above is kept.
      await stripe(env, fetchFn).refund({ paymentIntent: p.provider_payment, amountCents: back, paymentId: num(p.id) }); // the whole charge, or the part the refund schedule gives back
      // (amountCents is our total; when Stripe Tax is on, staff refund the tax part in the Stripe dashboard.)
    }
    await t.query(`UPDATE payments SET status = 'refunded', refunded_at = $2, refund_note = $3, refunded_cents = $4 WHERE id = $1`, [p.id, now, n, back]);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, 'refund', $2, $3, $4)`, [staffId, memberId, `payment ${p.id}`, `${override ? '[full refund override] ' : ''}${money(back)} back. ${n}`.slice(0, 500)]);
    await sendEmail(t, { memberId, template: 'refund', data: { paymentId: num(p.id) } });
  });
  return { refunded: true, refundedCents: Number(back) };
}
