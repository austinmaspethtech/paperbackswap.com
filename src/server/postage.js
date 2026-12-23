// Printable Postage: the sender weighs the book, picks Media Mail or Ground Advantage, and pays the
// postage plus the 55c Printable Postage fee from PBS Money. Standard members get one courtesy fee a
// month, Limited one a quarter (club-rules.md). Limited and A la Carte members earn a Free Swap per
// package. The first USPS scan marks the book mailed. EasyPost in test mode; with no key, a stand-in
// that prints a clearly marked TEST label and never touches USPS.

import { ClubError, one, num } from './db.js';
import { balances, membershipOf, moveRequestTo, markAddressSeen } from './club.js';
import { PRICES } from '../lib/rules.js';
import { easypost, easypostMode } from './providers.js';
import { sendEmail } from './email.js';

const FEE_CENTS = Math.round(PRICES.postagePrintingFee * 100);
export const SERVICE_LABEL = { media_mail: 'USPS Media Mail', ground_advantage: 'USPS Ground Advantage' };

/** Stand-in prices for the test site only (rough 2026 retail; real prices come from EasyPost). */
export function standInRates(ounces) {
  const oz = Number(ounces);
  const lbs = Math.max(1, Math.ceil(oz / 16));
  const rates = [{ service: 'media_mail', cents: 463 + (lbs - 1) * 89, days: 8 }];
  if (oz <= 15.99) rates.push({ service: 'ground_advantage', cents: oz <= 4 ? 540 : oz <= 8 ? 615 : oz <= 12 ? 690 : 865, days: 4 });
  return rates.map((r) => ({ ...r, rateId: `standin:${r.service}:${r.cents}:${oz}` }));
}

function checkOunces(raw) {
  const oz = Math.round(Number(raw) * 10) / 10;
  if (!(oz >= 1 && oz <= 1120)) throw new ClubError('bad_weight');
  return oz;
}

/** Is a courtesy fee left this month (Standard) or quarter (Limited)? */
async function courtesyLeft(q, memberId, level, now) {
  if (level === 'alacarte') return false;
  const m = now.getUTCMonth();
  const start = level === 'standard' ? new Date(Date.UTC(now.getUTCFullYear(), m, 1)) : new Date(Date.UTC(now.getUTCFullYear(), m - (m % 3), 1));
  const used = one(await q.query(`SELECT count(*)::int AS n FROM postage_labels WHERE member_id = $1 AND courtesy AND status <> 'void' AND created_at >= $2`, [memberId, start])).n;
  return used === 0;
}

/** What a member sees about their free label: Standard one a month, Limited one a quarter, A la Carte none. */
export async function freeLabelStatus(db, memberId, now = new Date()) {
  const level = await membershipOf(db, memberId, now);
  if (level === 'alacarte' || !level) return { level, kind: 'none', available: false };
  const m = now.getUTCMonth();
  const step = level === 'standard' ? 1 : 3;
  const next = new Date(Date.UTC(now.getUTCFullYear(), m - (m % step) + step, 1));
  const available = await courtesyLeft(db, memberId, level, now);
  return { level, kind: level === 'standard' ? 'month' : 'quarter', available, renewsOn: next.toISOString().slice(0, 10) };
}

const ADDR_SQL = (who) => `SELECT m.first_name || ' ' || m.last_name AS name, a.line1, a.line2, a.city, a.state, a.zip, a.military
  FROM members m LEFT JOIN member_addresses a ON a.member_id = m.id WHERE m.id = ${who}`;

async function loadRequest(q, memberId, requestId, lock = false) {
  const r = one(await q.query(`SELECT * FROM requests WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [requestId]));
  if (!r) throw new ClubError('not_found', 404);
  if (num(r.sender_id) !== memberId) throw new ClubError('not_yours', 403);
  if (r.status !== 'accepted') throw new ClubError('bad_status', 409);
  return r;
}

/** Prices for mailing this request at this weight. */
export async function quote(db, memberId, requestId, ounces, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() } = {}) {
  const oz = checkOunces(ounces);
  const r = await loadRequest(db, memberId, requestId);
  const from = one(await db.query(ADDR_SQL('$1'), [memberId]));
  const to = one(await db.query(ADDR_SQL('$1'), [r.requester_id]));
  if (!from?.line1) throw new ClubError('no_return_address');
  if (!to?.line1) throw new ClubError('no_address');
  const mode = easypostMode(env);
  let shipmentId = null, rates;
  if (mode === 'stand-in') rates = standInRates(oz);
  else if (mode === 'easypost-test' || mode === 'easypost-live') ({ shipmentId, rates } = await easypost(env, fetchFn).quote({ from, to, ounces: oz, reference: `PBS request ${r.id}` }));
  else throw new ClubError('postage_off', 503);
  if (!rates.length) throw new ClubError('no_rates', 502);
  const level = await membershipOf(db, memberId, now);
  const courtesy = await courtesyLeft(db, memberId, level, now);
  const feeCents = courtesy ? 0 : FEE_CENTS;
  return {
    test: mode !== 'easypost-live', provider: mode, shipmentId, ounces: oz, feeCents, courtesy, freeSwap: level !== 'standard',
    rates: rates.sort((a, b) => a.cents - b.cents).map((x) => ({ ...x, label: SERVICE_LABEL[x.service], totalCents: x.cents + feeCents })),
    moneyCents: (await balances(db, memberId)).moneyCents,
  };
}

/** Buy the label. PBS Money pays postage + fee in one ledger entry; a Free Swap is a second. */
export async function buyLabel(db, memberId, requestId, body, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() } = {}) {
  const mode = easypostMode(env);
  const oz = checkOunces(body.ounces);
  await loadRequest(db, memberId, requestId);
  if (one(await db.query(`SELECT 1 FROM postage_labels WHERE request_id = $1 AND status IN ('bought', 'in_transit', 'delivered', 'void_requested')`, [requestId]))) throw new ClubError('label_exists', 409);
  const level = await membershipOf(db, memberId, now);
  const courtesy = await courtesyLeft(db, memberId, level, now);
  const feeCents = courtesy ? 0 : FEE_CENTS;

  // Find the chosen rate from the provider, never from the browser.
  let rate;
  if (mode === 'stand-in') {
    rate = standInRates(oz).find((x) => x.rateId === body.rateId);
  } else if (mode === 'easypost-test' || mode === 'easypost-live') {
    if (!body.shipmentId) throw new ClubError('bad_request');
    rate = (await easypost(env, fetchFn).rates(String(body.shipmentId))).find((x) => x.rateId === body.rateId);
  } else throw new ClubError('postage_off', 503);
  if (!rate) throw new ClubError('quote_expired', 409);
  if ((await balances(db, memberId)).moneyCents < rate.cents + feeCents) throw new ClubError('not_enough_money_postage');

  let bought = { tracking: `TEST${String(Date.now()).slice(-10)}${String(requestId).padStart(6, '0')}`, labelUrl: null, cents: rate.cents, service: rate.service };
  if (mode !== 'stand-in') bought = await easypost(env, fetchFn).buy({ shipmentId: String(body.shipmentId), rateId: rate.rateId });

  const label = await db.tx(async (t) => {
    await loadRequest(t, memberId, requestId, true);
    const l = one(await t.query(
      `INSERT INTO postage_labels (request_id, member_id, service, ounces, postage_cents, fee_cents, courtesy, provider, shipment_ref, tracking, label_url, free_swap, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [requestId, memberId, bought.service || rate.service, oz, bought.cents || rate.cents, feeCents, courtesy, mode === 'stand-in' ? 'stand-in' : mode, body.shipmentId || null, bought.tracking, bought.labelUrl, level !== 'standard', now]));
    const ref = `label:${l.id}`;
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'printable_postage', $3)`, [memberId, -((bought.cents || rate.cents) + feeCents), ref]);
    if (level !== 'standard') await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'free_swap', 1, 'postage_free_swap', $2)`, [memberId, ref]);
    await t.query(`UPDATE requests SET tracking = $2 WHERE id = $1`, [requestId, bought.tracking]);
    await markAddressSeen(t, requestId, now); // a printed label: the requester can no longer cancel
    return num(l.id);
  });

  // Keep our own copy of the label in Cloudflare R2 (EasyPost's link expires), when the bucket is connected.
  if (env.LABELS && bought.labelUrl) {
    try {
      const pdf = await fetchFn(bought.labelUrl);
      if (pdf.ok) {
        const key = `labels/${label}.pdf`;
        await env.LABELS.put(key, await pdf.arrayBuffer(), { httpMetadata: { contentType: 'application/pdf' } });
        await db.query(`UPDATE postage_labels SET label_key = $2 WHERE id = $1`, [label, key]);
      }
    } catch (e) { console.error('label copy to R2 failed', e); }
  }
  return { labelId: label, tracking: bought.tracking, test: mode !== 'easypost-live' };
}

/** Void a label that hasn't been scanned yet. The money goes back to PBS Money, and the Free Swap is taken back. */
export async function voidLabel(db, memberId, labelId, { env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() } = {}) {
  const l = one(await db.query(`SELECT * FROM postage_labels WHERE id = $1`, [labelId]));
  if (!l) throw new ClubError('not_found', 404);
  if (num(l.member_id) !== memberId) throw new ClubError('not_yours', 403);
  if (l.status !== 'bought') throw new ClubError('label_used', 409);
  // A label can't be voided once it earned an Instant Credit, or after the sender canceled at the requester's ask:
  // members can't cancel printed postage (fraud). The team handles those refunds.
  const rq = one(await db.query(`SELECT instant_credit_at, canceled_at_requester_ask FROM requests WHERE id = $1`, [l.request_id]));
  if (rq && (rq.instant_credit_at || rq.canceled_at_requester_ask)) throw new ClubError('label_locked', 409);
  if (l.provider !== 'stand-in') {
    const r = await easypost(env, fetchFn).refund({ shipmentId: l.shipment_ref });
    if (r.refundStatus === 'rejected' || r.refundStatus === 'not_applicable') throw new ClubError('label_used', 409);
  }
  await db.tx(async (t) => {
    // Lock the request first so a void and a "mark mailed" can't both win (Instant Credit).
    const lock = one(await t.query(`SELECT instant_credit_at, canceled_at_requester_ask FROM requests WHERE id = $1 FOR UPDATE`, [l.request_id]));
    if (lock && (lock.instant_credit_at || lock.canceled_at_requester_ask)) throw new ClubError('label_locked', 409);
    const again = one(await t.query(`UPDATE postage_labels SET status = 'void', voided_at = $2 WHERE id = $1 AND status = 'bought' RETURNING id`, [labelId, now]));
    if (!again) throw new ClubError('label_used', 409);
    const ref = `label:${labelId}:void`;
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'money_cents', $2, 'postage_refund', $3)`, [memberId, l.postage_cents + l.fee_cents, ref]);
    if (l.free_swap && (await balances(t, memberId)).freeSwaps > 0) {
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref) VALUES ($1, 'free_swap', -1, 'postage_refund', $2)`, [memberId, ref]);
    }
    await t.query(`UPDATE requests SET tracking = NULL WHERE id = $1 AND tracking = $2 AND status = 'accepted'`, [l.request_id, l.tracking]);
    await sendEmail(t, { memberId, template: 'postage_refund', data: { labelId } });
  });
  return { voided: true };
}

/** A tracking update (EasyPost tracker webhook, or the test site's "pretend it was scanned"). */
export async function trackingUpdate(db, tracking, status, now = new Date()) {
  const l = one(await db.query(`SELECT * FROM postage_labels WHERE tracking = $1 AND status <> 'void' ORDER BY id DESC LIMIT 1`, [tracking]));
  if (!l) return { unknown: true };
  const moving = ['in_transit', 'out_for_delivery', 'available_for_pickup', 'delivered'].includes(status);
  if (!moving) return { ignored: status };
  await db.query(`UPDATE postage_labels SET status = $2 WHERE id = $1 AND status IN ('bought', 'in_transit')`, [l.id, status === 'delivered' ? 'delivered' : 'in_transit']);
  const r = one(await db.query(`SELECT status FROM requests WHERE id = $1`, [l.request_id]));
  if (r?.status === 'accepted') {
    await moveRequestTo(db, num(l.member_id), num(l.request_id), 'mailed', now, { tracking });
    return { markedMailed: true };
  }
  return { updated: true };
}

/** Test site only: pretend USPS scanned the package, so testers can see the book marked mailed. */
export async function testScan(db, memberId, labelId, { env = {}, now = new Date() } = {}) {
  if (easypostMode(env) !== 'stand-in') throw new ClubError('bad_request');
  const l = one(await db.query(`SELECT tracking, member_id FROM postage_labels WHERE id = $1`, [labelId]));
  if (!l) throw new ClubError('not_found', 404);
  if (num(l.member_id) !== memberId) throw new ClubError('not_yours', 403);
  return trackingUpdate(db, l.tracking, 'in_transit', now);
}

/** Labels for one of the sender's requests, plus what the label page needs to print. */
export async function labelsFor(db, memberId, requestId) {
  const r = one(await db.query(
    `SELECT r.id, r.status, r.sender_id, r.mail_by, w.title, w.author FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
     JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id WHERE r.id = $1`, [requestId]));
  if (!r) throw new ClubError('not_found', 404);
  if (num(r.sender_id) !== memberId) throw new ClubError('not_yours', 403);
  const labels = await db.query(`SELECT * FROM postage_labels WHERE request_id = $1 ORDER BY id DESC`, [requestId]);
  return {
    requestId: num(r.id), status: r.status, title: r.title, author: r.author, mailBy: r.mail_by ? new Date(r.mail_by).toISOString().slice(0, 10) : null,
    labels: labels.map((l) => ({
      id: num(l.id), service: l.service, serviceLabel: SERVICE_LABEL[l.service], ounces: Number(l.ounces), postageCents: l.postage_cents, feeCents: l.fee_cents,
      courtesy: l.courtesy, freeSwap: l.free_swap, tracking: l.tracking, status: l.status, test: l.provider !== 'easypost-live',
      standIn: l.provider === 'stand-in', hasPdf: !!(l.label_key || l.label_url), createdAt: l.created_at,
    })),
  };
}

/** The label PDF: our R2 copy, or EasyPost's link. Only for the sender. */
export async function labelPdf(db, memberId, labelId, env = {}) {
  const l = one(await db.query(`SELECT * FROM postage_labels WHERE id = $1`, [labelId]));
  if (!l) throw new ClubError('not_found', 404);
  if (num(l.member_id) !== memberId) throw new ClubError('not_yours', 403);
  if (l.label_key && env.LABELS) {
    const obj = await env.LABELS.get(l.label_key);
    if (obj) return new Response(obj.body, { headers: { 'content-type': 'application/pdf', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
  }
  if (l.label_url) return Response.redirect(l.label_url, 302);
  throw new ClubError('not_found', 404);
}
