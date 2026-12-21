// Requests and Wish List offers on the server. Every change happens in one transaction:
// the member's row is locked, balances are read from the ledger, the pure rules in
// src/lib/ledger.js decide, and the new rows and ledger entries are written together.
import { openRequest, moveRequest, overdue, systemActionDate } from '../lib/ledger.js';
import { DEADLINES, MEMBERSHIPS, REQUEST_DELAY_MINUTES, INACTIVE_REQUESTER, AUTO_RECEIVE, DIRECTED_DELIVERY } from '../lib/rules.js';
import { sendingRecords, directedOrder } from './senders.js';
import { ClubError, one, num } from './db.js';
import { maybeGiveWelcomeCredits } from './rewards.js';

const OPEN = ['requested', 'accepted', 'mailed'];
const OPEN_SQL = `('requested', 'accepted', 'mailed')`; // inlined: a fixed list, never member input
// A copy can be asked for only while its owner is active and not on Vacation Hold.
export const SENDER_OK = `EXISTS (SELECT 1 FROM members s WHERE s.id = pc.member_id AND s.status = 'active' AND NOT s.vacation_hold AND NOT s.shelf_hold)`;
/** A short note between the two members on a request (C25). */
const cleanNote = (v) => { const s = String(v ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, 500); return s || null; };
const dayStr = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);

// Who may move a request to each status. 'system' moves happen only in the sweep.
// What a requester can say went wrong with a book that arrived.
export const PROBLEMS = {
  damaged: 'Damaged in the mail',
  condition: 'Not in the condition the club asks for',
  wrong_book: 'Wrong book or edition',
  odor: 'Smoke, pet or musty smell',
  pages: 'Missing or loose pages',
  other: 'Something else',
};

const ACTOR = {
  accepted: 'sender', declined: 'sender', mailed: 'sender', canceled_by_sender: 'sender',
  canceled_by_requester: 'requester', received: 'requester', received_with_problem: 'requester',
  expired: 'system', lost: 'system',
};

export async function balances(q, memberId) {
  const b = one(await q.query(`SELECT credits, free_swaps, money_cents FROM member_balances WHERE member_id = $1`, [memberId]));
  return { credits: num(b?.credits ?? 0), freeSwaps: num(b?.free_swaps ?? 0), moneyCents: num(b?.money_cents ?? 0) };
}

/** Current membership level; no current membership means A la Carte. */
export async function membershipOf(q, memberId, now = new Date()) {
  const m = one(await q.query(
    `SELECT level FROM memberships WHERE member_id = $1 AND starts_on <= $2 AND (ends_on IS NULL OR ends_on >= $2)
     ORDER BY starts_on DESC LIMIT 1`, [memberId, dayStr(now)]));
  return m ? m.level : 'alacarte';
}

async function writeEntries(t, entries, requestId) {
  for (const e of entries) {
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, $2, $3, $4, $5)`,
      [e.memberId, e.kind, e.amount, e.reason, requestId ?? e.requestId ?? null]);
  }
}

const lockMember = (t, id) => t.query(`SELECT id FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [id]).then(one);

/** Order a posted copy. Used directly from a book page and when a Wish List offer is accepted. */
export async function requestCopy(db, memberId, copyId, now = new Date(), t0 = null, { note = null, addTo = null } = {}) {
  const freedCopies = [];
  const run = async (t) => {
    if (!(await lockMember(t, memberId))) throw new ClubError('not_a_member', 403);
    const copy = one(await t.query(
      `SELECT pc.id, pc.member_id, e.format, e.work_id, ${SENDER_OK} AS sender_ok FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
       WHERE pc.id = $1 AND pc.removed_at IS NULL FOR UPDATE OF pc`, [copyId]));
    if (!copy) throw new ClubError('copy_gone', 409);
    if (!copy.sender_ok) throw new ClubError('sender_away', 409);
    if (num(copy.member_id) === memberId) throw new ClubError('own_copy');
    const busy = one(await t.query(`SELECT 1 FROM requests WHERE copy_id = $1 AND status IN ${OPEN_SQL}`, [copyId]));
    if (busy) throw new ClubError('copy_gone', 409);
    const offer = one(await t.query(`SELECT id, member_id FROM wish_offers WHERE copy_id = $1 AND status = 'open'`, [copyId]));
    if (offer && num(offer.member_id) !== memberId) throw new ClubError('copy_offered', 409);

    // Adding to a request in its first hour: same sender, same hidden hour, and the sender sees them together.
    let bundle = null;
    let sees = new Date(now.getTime() + REQUEST_DELAY_MINUTES * 60000);
    if (addTo) {
      const first = one(await t.query(`SELECT id, bundle_id, sender_id, sender_sees_at, status, requester_id FROM requests WHERE id = $1 FOR UPDATE`, [addTo]));
      if (!first || num(first.requester_id) !== memberId) throw new ClubError('not_found', 404);
      if (first.status !== 'requested' || !first.sender_sees_at || new Date(first.sender_sees_at) <= now) throw new ClubError('too_late_to_add', 409);
      if (num(first.sender_id) !== num(copy.member_id)) throw new ClubError('other_sender', 409);
      const dup = one(await t.query(
        `SELECT 1 FROM requests r JOIN posted_copies p ON p.id = r.copy_id JOIN editions e ON e.isbn = p.isbn
         WHERE r.requester_id = $1 AND e.work_id = $2 AND r.status IN ${OPEN_SQL}`, [memberId, copy.work_id]));
      if (dup) throw new ClubError('already_requested', 409);
      bundle = num(first.bundle_id ?? first.id);
      sees = new Date(first.sender_sees_at);
    }
    const membership = await membershipOf(t, memberId, now);
    let plan;
    try { plan = openRequest({ requestId: null, requesterId: memberId, book: { format: copy.format === 'audio_cd' ? 'Audio CD' : 'Paperback' }, membership, balances: await balances(t, memberId) }); }
    catch (e) { throw new ClubError(e.message); } // not_enough_credits, not_enough_money
    const req = one(await t.query(
      `INSERT INTO requests (copy_id, requester_id, sender_id, credits_held, requested_at, requester_note, sender_sees_at, bundle_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [copyId, memberId, copy.member_id, plan.credits, now, cleanNote(note), sees, bundle]));
    await writeEntries(t, plan.entries, req.id);
    if (offer) await t.query(`UPDATE wish_offers SET status = 'accepted', responded_at = $2 WHERE id = $1`, [offer.id, now]);
    // Any other open offer of this book to the same member closes: they've ordered it. The copy goes to the next in line.
    const others = await t.query(
      `UPDATE wish_offers o SET status = 'withdrawn', responded_at = $3
       FROM posted_copies p, editions e
       WHERE o.member_id = $1 AND o.status = 'open' AND o.copy_id <> $4 AND p.id = o.copy_id AND e.isbn = p.isbn AND e.work_id = $2
       RETURNING o.copy_id`, [memberId, copy.work_id, now, copyId]);
    freedCopies.push(...others.map((o) => num(o.copy_id)));
    await t.query(`DELETE FROM wishes WHERE member_id = $1 AND work_id = $2`, [memberId, copy.work_id]);
    return { requestId: num(req.id), credits: plan.credits, bundleId: bundle };
  };
  if (t0) return run(t0); // inside offerCopy's transaction: nothing else to close
  const out = await db.tx(run);
  for (const c of freedCopies) await offerCopy(db, c, now);
  return out;
}

/** A sender can't answer a request during its first hour: they can't see it yet (Liese, Dec 17). Called by the API before it moves a request. */
export async function assertSenderMaySee(db, memberId, requestId, now = new Date()) {
  const r = one(await db.query(`SELECT sender_id, status, sender_sees_at FROM requests WHERE id = $1`, [requestId]));
  if (r && num(r.sender_id) === memberId && r.status === 'requested' && r.sender_sees_at && new Date(r.sender_sees_at) > now) throw new ClubError('not_found', 404);
}

/** Move a request on (accept, decline, mailed, received, cancel). `actor` is a member id or 'system'. */
export async function moveRequestTo(db, actor, requestId, to, now = new Date(), extra = {}) {
  const role = ACTOR[to];
  if (!role) throw new ClubError('bad_status');
  let senderId = null;
  let restoredWork = null;
  const freed = await db.tx(async (t) => {
    const r = one(await t.query(`SELECT r.*, pc.isbn FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.id = $1 FOR UPDATE OF r`, [requestId]));
    if (!r) throw new ClubError('not_found', 404);
    const req = { id: num(r.id), requesterId: num(r.requester_id), senderId: num(r.sender_id), creditsHeld: r.credits_held, status: r.status };
    // A sender may cancel because the requester asked them to; it works like staff's requestor cancel (Liese's idea, Dec 17).
    const askedCancel = extra.requesterAsked === true && to === 'canceled_by_requester' && actor === req.senderId;
    const allowed = askedCancel || (actor === 'system' ? (role === 'system' || (to === 'received' && extra.systemReceived === true)) : (role === 'sender' && actor === req.senderId) || (role === 'requester' && actor === req.requesterId));
    if (!allowed) throw new ClubError('not_yours', 403);
    senderId = req.senderId;
    // Once the sender has opened or printed the address the requester can't cancel: the book may already be in the mail
    // (Liese, Dec 17). Staff can still cancel for them.
    if (to === 'canceled_by_requester' && r.address_viewed_at && !extra.staff && !askedCancel) throw new ClubError('address_printed', 409);
    let plan;
    try { plan = moveRequest(req, to); } catch { throw new ClubError('bad_status', 409); }
    // The sender was already credited when the book was marked mailed (Instant Credit): arrival pays nothing more,
    // and a lost book never takes that credit back.
    if (r.instant_credit_at) plan.entries = plan.entries.filter((e) => e.reason !== 'mailed_credit');

    const set = { status: to };
    if (askedCancel) set.canceled_at_requester_ask = true;
    if (to === 'accepted') { set.accepted_at = now; set.mail_by = dayStr(addDays(now, DEADLINES.mailByDaysAfterAccept)); }
    if (to === 'received' && extra.systemReceived) { set.received_by_system = true; set.auto_receive_reason = extra.autoReceiveReason === 'delivered_scan' ? 'delivered_scan' : 'inactive'; }
    if (to === 'mailed') { set.mailed_at = now; if (extra.tracking) set.tracking = String(extra.tracking).slice(0, 64); if (cleanNote(extra.note)) set.mail_note = cleanNote(extra.note); }
    if (!OPEN.includes(to)) set.closed_at = now;
    const cols = Object.keys(set);
    await t.query(`UPDATE requests SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [req.id, ...cols.map((c) => set[c])]);
    await writeEntries(t, plan.entries, req.id);
    if (to === 'mailed' && (await instantCreditEarned(t, r))) {
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, 'credit', $2, 'instant_credit', $3)`, [req.senderId, r.credits_held, req.id]);
      await t.query(`UPDATE requests SET instant_credit_at = $2 WHERE id = $1`, [req.id, now]);
    }

    if (to === 'received_with_problem') {
      const what = PROBLEMS[extra.problem] || PROBLEMS.other;
      const note = String(extra.details || '').replace(/\r/g, '').trim().slice(0, 2000);
      await t.query(
        `INSERT INTO support_tickets (member_id, subject, body, kind, request_id, created_at) VALUES ($1, $2, $3, 'problem', $4, $5)`,
        [req.requesterId, `Problem with a received book: ${what}`, note || what, req.id, now]);
    }
    if (to === 'received' || to === 'received_with_problem') {
      if (extra.greatJob === true) await t.query(`UPDATE requests SET great_job = true WHERE id = $1`, [req.id]);
      await t.query(`UPDATE posted_copies SET removed_at = $2 WHERE id = $1`, [r.copy_id, now]);
      return null;
    }
    // Canceled by the sender means they no longer have it; a lost book is gone too.
    if (to === 'canceled_by_sender' || to === 'lost') await t.query(`UPDATE posted_copies SET removed_at = $2 WHERE id = $1`, [r.copy_id, now]);
    // Any request that ends without the book arriving gives back the Swap Fee or Free Swap it used (Liese, Dec 17).
    if (!OPEN.includes(to)) for (const [reason, kind, back, why] of [['swap_fee', 'money_cents', 'swap_fee_refund', 'fee'], ['free_swap_used', 'free_swap', 'free_swap_returned', 'swap']]) {
      const used = one(await t.query(`SELECT -sum(amount)::int AS n FROM ledger_entries WHERE request_id = $1 AND member_id = $2 AND reason = $3`, [req.id, req.requesterId, reason]));
      if (used && used.n > 0) await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id, external_ref) VALUES ($1, $2, $3, $4, $5, $6)`,
        [req.requesterId, kind, used.n, back, req.id, `request:${req.id}:${why}_back`]);
    }
    // The wish comes back with the date it had, so it keeps its place in line (Liese, Dec 17). A lost book that can be had
    // right now from another copy goes on the Reminder List instead, since an available book can't be an active wish.
    if (r.wished_since && ['declined', 'expired', 'canceled_by_requester', 'canceled_by_sender', 'lost'].includes(to)) {
      const work = one(await t.query(`SELECT work_id FROM editions WHERE isbn = $1`, [r.isbn]));
      if (to === 'lost' && work && (await availableCopies(t, num(work.work_id))).length) {
        await t.query(
          `INSERT INTO member_lists (member_id, work_id, list, added_at) VALUES ($1, $2, 'reminder', $3) ON CONFLICT (member_id, work_id, list) DO NOTHING`,
          [req.requesterId, work.work_id, now]);
      } else {
        await t.query(
          `INSERT INTO wishes (member_id, work_id, added_at)
           SELECT $1, e.work_id, $2 FROM editions e WHERE e.isbn = $3
           ON CONFLICT (member_id, work_id) DO NOTHING`,
          [req.requesterId, r.wished_since, r.isbn]);
        restoredWork = work && num(work.work_id);
      }
    }
    // Declined or canceled before mailing: the copy is free again for the next wisher.
    if (['declined', 'expired', 'canceled_by_requester'].includes(to) && r.status !== 'mailed') return num(r.copy_id);
    return null;
  });
  if (freed) await offerCopy(db, freed, now);
  // The wish is back in line: if other copies are already on the shelf, offer one now (as when a wish is added).
  if (restoredWork) for (const copyId of await availableCopies(db, restoredWork)) {
    const o = await offerCopy(db, copyId, now);
    if (o.done === 'offered' || o.done === 'auto_requested') break;
  }
  // A book arrived: the sender may now have earned their Welcome Credits.
  if (to === 'received' && senderId) await maybeGiveWelcomeCredits(db, senderId, now);
  return { status: to };
}

/** Instant Credit: the sender has the feature on, printed PBS postage for this request, and has a good sending record. */
async function instantCreditEarned(t, r) {
  const s = one(await t.query(`SELECT instant_credit_on FROM members WHERE id = $1`, [r.sender_id]));
  if (!s?.instant_credit_on) return false;
  const label = one(await t.query(`SELECT 1 FROM postage_labels WHERE request_id = $1 AND status IN ('bought', 'in_transit', 'delivered')`, [r.id]));
  if (!label) return false;
  return (await sendingRecords(t, [num(r.sender_id)]))[num(r.sender_id)].goodRecord;
}

// A swap that ended without the book arriving, but the sender may have mailed it.
export const LATE_OK = ['lost', 'expired', 'canceled_by_requester', 'canceled_by_sender'];
export const LATE_DAYS = 180;

/**
 * Launch list C25 (old rule, docs/questions.md 7): a book marked lost, or a request canceled or
 * expired after the sender said yes, arrives after all. The requester marks it received from
 * My History: their credit goes to the sender, just as if it had arrived on time.
 */
export async function arrivedLate(db, memberId, requestId, now = new Date(), { problem = null, details = '', greatJob = false } = {}) {
  const senderId = await db.tx(async (t) => {
    await lockMember(t, memberId);
    const r = one(await t.query(`SELECT * FROM requests WHERE id = $1 FOR UPDATE`, [requestId]));
    if (!r || num(r.requester_id) !== memberId) throw new ClubError('not_found', 404);
    if (!LATE_OK.includes(r.status) || !r.accepted_at) throw new ClubError('bad_status', 409);
    if (now - new Date(r.closed_at) > LATE_DAYS * 864e5) throw new ClubError('too_late', 409);
    if ((await balances(t, memberId)).credits < r.credits_held) throw new ClubError('not_enough_credits');
    const to = problem ? 'received_with_problem' : 'received';
    await t.query(`UPDATE requests SET status = $2, arrived_late_at = $3, great_job = $4 WHERE id = $1`, [requestId, to, now, greatJob === true]);
    await writeEntries(t, [
      { memberId, kind: 'credit', amount: -r.credits_held, reason: 'late_arrival' },
      // An Instant Credit was kept when the book was lost, so the sender isn't paid twice.
      ...(r.instant_credit_at ? [] : [{ memberId: num(r.sender_id), kind: 'credit', amount: r.credits_held, reason: 'mailed_credit' }]),
    ], requestId);
    if (problem) {
      const what = PROBLEMS[problem] || PROBLEMS.other;
      await t.query(`INSERT INTO support_tickets (member_id, subject, body, kind, request_id, created_at) VALUES ($1, $2, $3, 'problem', $4, $5)`,
        [memberId, `Problem with a received book: ${what}`, String(details || '').trim().slice(0, 2000) || what, requestId, now]);
    }
    // The book came after all: the wish (or Reminder List entry) it put back is no longer wanted.
    await t.query(`DELETE FROM wishes w USING editions e, posted_copies pc WHERE pc.id = $2 AND e.isbn = pc.isbn AND w.work_id = e.work_id AND w.member_id = $1`, [memberId, r.copy_id]);
    await t.query(`DELETE FROM member_lists l USING editions e, posted_copies pc WHERE pc.id = $2 AND e.isbn = pc.isbn AND l.work_id = e.work_id AND l.member_id = $1 AND l.list = 'reminder'`, [memberId, r.copy_id]);
    // The requests trigger emails the sender (book_received), as for any arrival.
    return num(r.sender_id);
  });
  await maybeGiveWelcomeCredits(db, senderId, now);
  return { status: 'received' };
}

/** Add a book to a member's Wish List. Place in line is the date added (FAQ 242). */
export async function addWish(db, memberId, workId, now = new Date()) {
  const id = await db.tx(async (t) => {
    if (!(await lockMember(t, memberId))) throw new ClubError('not_a_member', 403);
    const level = await membershipOf(t, memberId, now);
    const n = one(await t.query(`SELECT count(*)::int AS n FROM wishes WHERE member_id = $1`, [memberId])).n;
    if (n >= MEMBERSHIPS[level].wishLimit) throw new ClubError('wish_limit');
    const w = one(await t.query(
      `INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3) ON CONFLICT (member_id, work_id) DO NOTHING RETURNING id`,
      [memberId, workId, now]));
    return w ? num(w.id) : null;
  });
  if (id) {
    // A copy may already be waiting.
    // At most one offer per new wish: stop once a copy has gone to someone.
    for (const c of await availableCopies(db, workId)) {
      const o = await offerCopy(db, c, now);
      if (o.done === 'offered' || o.done === 'auto_requested') break;
    }
  }
  return { wishId: id };
}

/** 1-based place in line, counting only wishes that are active (FAQ 242). */
export async function placeInLine(db, memberId, workId) {
  const r = one(await db.query(
    `WITH line AS (
       SELECT w.member_id, row_number() OVER (ORDER BY w.added_at, w.id) AS place
       FROM wishes w JOIN members m ON m.id = w.member_id
       WHERE w.work_id = $2 AND NOT w.on_hold AND (NOT m.vacation_hold OR w.auto_request))
     SELECT place FROM line WHERE member_id = $1`, [memberId, workId]));
  return r ? num(r.place) : null;
}

export async function availableCopies(q, workId) {
  const rows = await q.query(
    `SELECT pc.id FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
     WHERE e.work_id = $1 AND pc.removed_at IS NULL AND ${SENDER_OK}
       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ${OPEN_SQL})
       AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open')
     ORDER BY pc.posted_at, pc.id`, [workId]);
  return rows.map((r) => num(r.id));
}

/**
 * Offer a free copy to the first member in line who hasn't already passed on it.
 * Auto-request wishes are ordered straight away when the member can afford it; otherwise
 * they get a 48-hour offer like everyone else. Returns what happened.
 */
export async function offerCopy(db, copyId, now = new Date()) {
  for (let guard = 0; guard < 50; guard++) {
    const next = await db.tx(async (t) => {
      const copy = one(await t.query(
        `SELECT pc.id, pc.member_id, e.work_id, e.format FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
         WHERE pc.id = $1 AND pc.removed_at IS NULL AND ${SENDER_OK} FOR UPDATE OF pc`, [copyId]));
      if (!copy) return { done: 'gone' };
      const busy = one(await t.query(
        `SELECT 1 FROM requests WHERE copy_id = $1 AND status IN ${OPEN_SQL}
         UNION ALL SELECT 1 FROM wish_offers WHERE copy_id = $1 AND status = 'open'`, [copyId]));
      if (busy) return { done: 'busy' };
      const w = one(await t.query(
        `SELECT w.id, w.member_id, w.auto_request FROM wishes w JOIN members m ON m.id = w.member_id
         WHERE w.work_id = $1 AND NOT w.on_hold AND m.status = 'active' AND (NOT m.vacation_hold OR w.auto_request)
           AND w.member_id <> $2 AND (w.formats IS NULL OR $4::book_format = ANY (w.formats))
           AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = $3 AND o.member_id = w.member_id)
           AND NOT EXISTS (SELECT 1 FROM requests q WHERE q.copy_id = $3 AND q.requester_id = w.member_id)
           AND NOT EXISTS (SELECT 1 FROM requests r JOIN posted_copies p ON p.id = r.copy_id JOIN editions e ON e.isbn = p.isbn
                           WHERE r.requester_id = w.member_id AND e.work_id = $1 AND r.status IN ${OPEN_SQL})
         ORDER BY w.added_at, w.id LIMIT 1`, [copy.work_id, copy.member_id, copyId, copy.format]));
      if (!w) return { done: 'nobody' };
      const offer = one(await t.query(
        `INSERT INTO wish_offers (copy_id, wish_id, member_id, offered_at, expires_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [copyId, w.id, w.member_id, now, new Date(now.getTime() + DEADLINES.wishOfferHours * 3600e3)]));
      if (w.auto_request) {
        await t.query('SAVEPOINT auto');
        try {
          const r = await requestCopy(db, num(w.member_id), copyId, now, t);
          return { done: 'auto_requested', memberId: num(w.member_id), requestId: r.requestId };
        } catch (e) {
          if (!(e instanceof ClubError)) throw e;
          await t.query('ROLLBACK TO SAVEPOINT auto'); // can't afford it: a normal offer instead
        }
      }
      await t.query(`INSERT INTO email_outbox (member_id, template, data) SELECT $1, 'wish_offer', $2::jsonb FROM members WHERE id = $1 AND offer_email`,
        [w.member_id, JSON.stringify({ offerId: num(offer.id), copyId })]);
      return { done: 'offered', memberId: num(w.member_id), offerId: num(offer.id) };
    });
    if (next.done) return next;
  }
  return { done: 'nobody' };
}

/**
 * Answer an offer. 'accept' orders the book. 'not_now' passes on this copy, keeps the wish's place in
 * line and puts the wish on hold (once per book). 'decline' passes and takes the book off the Wish List.
 * Not answering within 48 hours acts like Not Now (the sweep holds the wish and keeps its date), except
 * when Not Now was already used on that book: then the wish comes off the list.
 */
export async function answerOffer(db, memberId, offerId, action, now = new Date()) {
  const o = one(await db.query(`SELECT * FROM wish_offers WHERE id = $1`, [offerId]));
  if (!o || num(o.member_id) !== memberId) throw new ClubError('not_found', 404);
  if (o.status !== 'open' || new Date(o.expires_at) <= now) throw new ClubError('offer_closed', 409);
  if (action === 'accept') return requestCopy(db, memberId, num(o.copy_id), now);
  if (action !== 'not_now' && action !== 'decline') throw new ClubError('bad_action');
  let passOn = [];
  await db.tx(async (t) => {
    const cur = one(await t.query(`SELECT status FROM wish_offers WHERE id = $1 FOR UPDATE`, [offerId]));
    if (cur.status !== 'open') throw new ClubError('offer_closed', 409);
    if (action === 'not_now') {
      const w = o.wish_id && one(await t.query(`SELECT not_now_used FROM wishes WHERE id = $1`, [o.wish_id]));
      if (w && w.not_now_used) throw new ClubError('not_now_used');
      // Not Now keeps the place in line, puts the wish on hold, and works once per book (Liese, Dec 17).
      if (w) {
        await t.query(`UPDATE wishes SET not_now_used = true, on_hold = true WHERE id = $1`, [o.wish_id]);
        // Another copy may have been offered for the same wish: withdraw it so the held wish isn't lost when it expires.
        passOn = await t.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE wish_id = $1 AND status = 'open' AND id <> $3 RETURNING copy_id`, [o.wish_id, now, offerId]);
      }
    } else if (o.wish_id) {
      await t.query(`DELETE FROM wishes WHERE id = $1`, [o.wish_id]);
    }
    await t.query(`UPDATE wish_offers SET status = $2, responded_at = $3 WHERE id = $1`, [offerId, action === 'not_now' ? 'not_now' : 'declined', now]);
  });
  await offerCopy(db, num(o.copy_id), now);
  for (const x of passOn) await offerCopy(db, num(x.copy_id), now);
  return { status: action };
}

/** Run every few minutes: expire overdue requests and offers, mark lost books, pass copies on. */
export async function sweep(db, now = new Date()) {
  const out = { expiredRequests: 0, lost: 0, expiredOffers: 0 };
  const open = await db.query(
    `SELECT r.id, r.status, r.requested_at, r.mail_by, r.mailed_at, r.requester_id, r.login_notices, r.delivered_scan_at, r.auto_receive_blocked,
            coalesce(rq.last_seen_at, rq.joined_on::timestamptz) AS seen_at,
            (a1.state IN ('AK','HI','PR','GU','VI','AS','MP') OR a1.military OR a2.state IN ('AK','HI','PR','GU','VI','AS','MP') OR a2.military) AS outside
     FROM requests r JOIN members rq ON rq.id = r.requester_id
     LEFT JOIN member_addresses a1 ON a1.member_id = r.requester_id LEFT JOIN member_addresses a2 ON a2.member_id = r.sender_id
     WHERE r.status IN ${OPEN_SQL}`);
  for (const r of open) {
    const to = overdue({ status: r.status, requestedAt: r.requested_at, mailBy: r.mail_by && (typeof r.mail_by === 'string' ? r.mail_by : dayStr(new Date(r.mail_by))), mailedAt: r.mailed_at, outsideContiguous: !!r.outside }, now);
    // The system action date (Liese, Dec 21): a mailed book is marked received for the requester if USPS scanned it delivered
    // before that date, or the requester has not logged in within the 14 days before it. Otherwise it is lost. Staff can undo
    // an auto-receive (undoAutoReceive), which also stops the system doing it again for that request.
    // Staff undid an auto-receive: it is a disputed book they settle by hand, so the sweep leaves it alone.
    if (r.status === 'mailed' && r.auto_receive_blocked) continue;
    if (r.status === 'mailed') {
      const limit = r.outside ? DEADLINES.lostAfterDaysOutside : DEADLINES.lostAfterDaysContiguous;
      const action = systemActionDate(r.mailed_at, limit);
      const away = AUTO_RECEIVE.whenInactive && (!r.seen_at || new Date(r.seen_at) < new Date(action.getTime() - INACTIVE_REQUESTER.noLoginDays * 864e5));
      // Last chance: an away requester who never got a scheduled login email (they only drifted away after the last
      // step) is told 2 days before the system action date.
      if (away && !to && r.login_notices === 0 && (action - now) / 864e5 <= 2) {
        const sent = await db.tx(async (t) => {
          const u = one(await t.query(`UPDATE requests SET login_notices = login_notices + 1, last_notice_at = $2 WHERE id = $1 AND login_notices = 0 RETURNING id`, [r.id, now]));
          if (!u) return false;
          await t.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'login_reminder', $2::jsonb)`, [r.requester_id, JSON.stringify({ requestId: num(r.id) })]);
          return true;
        });
        if (sent) out.loginReminders = (out.loginReminders || 0) + 1;
      }
      if (to === 'lost') {
        const scanned = AUTO_RECEIVE.whenDeliveredScan && r.delivered_scan_at && new Date(r.delivered_scan_at) < action;
        const reason = scanned ? 'delivered_scan' : away ? 'inactive' : null;
        if (reason) {
          await moveRequestTo(db, 'system', num(r.id), 'received', now, { systemReceived: true, autoReceiveReason: reason });
          out.receivedBySystem = (out.receivedBySystem || 0) + 1;
          out[reason === 'delivered_scan' ? 'receivedByScan' : 'receivedInactive'] = (out[reason === 'delivered_scan' ? 'receivedByScan' : 'receivedInactive'] || 0) + 1;
          continue;
        }
      }
    }
    if (!to) continue;
    await moveRequestTo(db, 'system', num(r.id), to, now);
    out[to === 'lost' ? 'lost' : 'expiredRequests']++;
  }
  // Offers left open by mistake: the wish is gone, or the member already has this book on its way.
  const orphans = await db.query(
    `UPDATE wish_offers o SET status = 'withdrawn', responded_at = $1
     WHERE o.status = 'open' AND (o.wish_id IS NULL OR EXISTS (
       SELECT 1 FROM requests r JOIN posted_copies p ON p.id = r.copy_id JOIN editions e ON e.isbn = p.isbn
       JOIN posted_copies oc ON oc.id = o.copy_id JOIN editions oe ON oe.isbn = oc.isbn
       WHERE r.requester_id = o.member_id AND e.work_id = oe.work_id AND r.status IN ${OPEN_SQL}))
     RETURNING copy_id`, [now]);
  out.orphanOffers = orphans.length;
  for (const s of orphans) await offerCopy(db, num(s.copy_id), now);
  const stale = await db.query(`UPDATE wish_offers SET status = 'expired', responded_at = $1 WHERE status = 'open' AND expires_at <= $1 RETURNING copy_id, wish_id`, [now]);
  out.expiredOffers = stale.length;
  // Letting the 48 hours pass acts like Not Now (Liese, Dec 17): the wish goes on hold and keeps its date, so
  // its place in line is kept. Not Now works once per book, so a wish that already used it comes off the list.
  const missed = stale.map((s) => s.wish_id).filter(Boolean);
  let passed = [];
  if (missed.length) {
    const held = await db.query(
      `UPDATE wishes w SET not_now_used = true, on_hold = true
       WHERE w.id = ANY($1::bigint[]) AND NOT w.on_hold AND NOT w.not_now_used
         AND NOT EXISTS (SELECT 1 FROM members m WHERE m.id = w.member_id AND m.vacation_hold) RETURNING w.id`, [missed]);
    out.heldAfterTimeout = held.length;
    if (held.length) {
      // Any other copy offered for the same wish is withdrawn and passed on, so the held wish isn't lost when it expires.
      passed = await db.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE wish_id = ANY($1::bigint[]) AND status = 'open' RETURNING copy_id`, [held.map((h) => h.id), now]);
    }
    await db.query(`DELETE FROM wishes w WHERE w.id = ANY($1::bigint[]) AND NOT w.on_hold AND NOT EXISTS (SELECT 1 FROM members m WHERE m.id = w.member_id AND m.vacation_hold)`, [missed]);
  }
  for (const s of stale) await offerCopy(db, num(s.copy_id), now);
  for (const x of passed) await offerCopy(db, num(x.copy_id), now);
  return out;
}

/**
 * Staff undo an auto-received book (the requester says it never came, even if USPS scanned it delivered). The request goes
 * back to "mailed", the sender's Book Credit from the receipt is taken back, the copy is back on record, and the system never
 * auto-receives it again. Staff then settle it by hand (received, received with problem, or lost). Only a request the
 * system marked received can be undone. A Welcome Credit the sender may have earned from the receipt is not taken back.
 */
export async function undoAutoReceive(db, requestId, now = new Date()) {
  return db.tx(async (t) => {
    const r = one(await t.query(`SELECT * FROM requests WHERE id = $1 FOR UPDATE`, [requestId]));
    if (!r) throw new ClubError('not_found', 404);
    if (r.status !== 'received' || !r.received_by_system) throw new ClubError('bad_status', 409);
    const open = one(await t.query(`SELECT 1 AS x FROM requests WHERE copy_id = $1 AND id <> $2 AND status IN ${OPEN_SQL}`, [r.copy_id, r.id]));
    if (open) throw new ClubError('bad_status', 409);
    // Take back exactly the credit the receipt gave (none if Instant Credit paid it earlier and stays).
    const paid = one(await t.query(`SELECT sum(amount)::int AS n FROM ledger_entries WHERE request_id = $1 AND member_id = $2 AND reason = 'mailed_credit'`, [r.id, r.sender_id]));
    const back = one(await t.query(`SELECT sum(amount)::int AS n FROM ledger_entries WHERE request_id = $1 AND member_id = $2 AND reason = 'auto_receive_undone'`, [r.id, r.sender_id]));
    const owed = (paid?.n || 0) + (back?.n || 0);
    if (owed > 0) await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, 'credit', $2, 'auto_receive_undone', $3)`, [r.sender_id, -owed, r.id]);
    await t.query(`SELECT set_config('pbs.no_email', 'on', true)`); // the move back to mailed must not tell the requester "it's on its way"
    await t.query(`UPDATE requests SET status = 'mailed', closed_at = NULL, received_by_system = false, auto_receive_blocked = true, great_job = false WHERE id = $1`, [r.id]);
    await t.query(`UPDATE posted_copies SET removed_at = NULL WHERE id = $1`, [r.copy_id]);
    return { status: 'mailed' };
  });
}

/** The sender opens (or prints) the mailing address. From here the requester can no longer cancel (Liese, Dec 17). */
export async function markAddressSeen(q, requestId, now = new Date()) {
  await q.query(`UPDATE requests SET address_viewed_at = coalesce(address_viewed_at, $2) WHERE id = $1`, [requestId, now]);
}
export async function viewAddress(db, memberId, requestId, now = new Date()) {
  // One statement is the gate: it only marks the address seen if the request is still accepted and this is its sender.
  const r = one(await db.query(
    `UPDATE requests r SET address_viewed_at = coalesce(r.address_viewed_at, $3)
     FROM members rq, member_addresses a
     WHERE r.id = $1 AND r.sender_id = $2 AND r.status = 'accepted' AND rq.id = r.requester_id AND a.member_id = r.requester_id
     RETURNING rq.first_name || ' ' || rq.last_name AS name, a.line1, a.line2, a.city, a.state, a.zip`, [requestId, memberId, now]));
  if (!r) {
    const own = one(await db.query(`SELECT status FROM requests WHERE id = $1 AND sender_id = $2`, [requestId, memberId]));
    if (!own) throw new ClubError('not_found', 404);
    if (own.status === 'requested') throw new ClubError('not_found', 404); // not visible to the sender yet
    throw new ClubError(own.status === 'accepted' ? 'no_address' : 'bad_status', 409);
  }
  return { shipTo: { name: r.name, line1: r.line1, line2: r.line2, city: r.city, state: r.state, zip: r.zip } };
}

/** Numbers for the at-a-glance strip. */
export async function glance(db, memberId, now = new Date()) {
  const b = await balances(db, memberId);
  const c = one(await db.query(
    `SELECT count(*) FILTER (WHERE sender_id = $1 AND status = 'accepted')::int AS to_mail,
            count(*) FILTER (WHERE requester_id = $1 AND status = 'mailed')::int AS to_receive,
            count(*) FILTER (WHERE sender_id = $1 AND status = 'requested' AND (sender_sees_at IS NULL OR sender_sees_at <= $2))::int AS to_answer
     FROM requests WHERE sender_id = $1 OR requester_id = $1`, [memberId, now]));
  const o = one(await db.query(
    // "Wishes granted" counts a wish only once the book has arrived, the same rule the Stamps use.
    `SELECT count(*) FILTER (WHERE o.status = 'open')::int AS open,
            count(*) FILTER (WHERE o.status = 'accepted' AND EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = o.copy_id AND r.requester_id = o.member_id
              AND r.status IN ('received', 'received_with_problem')))::int AS granted
     FROM wish_offers o WHERE o.member_id = $1`, [memberId]));
  const unread = one(await db.query(`SELECT count(*)::int AS n FROM messages WHERE to_id = $1 AND read_at IS NULL AND NOT deleted_by_recipient AND NOT hidden`, [memberId])).n;
  const fx = one(await db.query(`SELECT min(ends_on) AS e FROM memberships WHERE member_id = $1 AND free_swaps_granted > 0 AND free_swaps_expired_at IS NULL AND ends_on >= $2`, [memberId, dayStr(now)]));
  return { ...b, toMail: c.to_mail, toReceive: c.to_receive, toAnswer: c.to_answer, offers: o.open, granted: o.granted, unread, freeSwapsEndOn: b.freeSwaps > 0 && fx?.e ? new Date(fx.e).toISOString().slice(0, 10) : null };
}

/** The work an ISBN belongs to, or null. */
export async function workForIsbn(q, isbn) {
  const r = one(await q.query(`SELECT work_id FROM editions WHERE isbn = $1`, [isbn]));
  return r ? num(r.work_id) : null;
}

/** What a signed-in member sees on a book page: copies free now, their wish and place, open request. */
export async function bookStatus(db, memberId, isbn) {
  const workId = await workForIsbn(db, isbn);
  if (!workId) return { known: false };
  const mine = memberId && one(await db.query(`SELECT id FROM wishes WHERE member_id = $1 AND work_id = $2`, [memberId, workId]));
  const req = memberId && one(await db.query(
    `SELECT r.id, r.status FROM requests r JOIN posted_copies p ON p.id = r.copy_id JOIN editions e ON e.isbn = p.isbn
     WHERE r.requester_id = $1 AND e.work_id = $2 AND r.status IN ${OPEN_SQL} LIMIT 1`, [memberId, workId]));
  const others = one(await db.query(
    `SELECT count(*)::int AS n FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
     WHERE e.work_id = $1 AND pc.removed_at IS NULL AND pc.member_id IS DISTINCT FROM $2 AND ${SENDER_OK}
       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ${OPEN_SQL})
       AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open' AND o.member_id IS DISTINCT FROM $2)`, [workId, memberId])).n;
  const holders = await db.query(
    `SELECT coalesce(m.nickname, m.first_name || ' ' || left(m.last_name, 1) || '.') AS name, m.joined_on, pc.condition_note, e.format, m.home_smoke_free, m.home_pet_free
     FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN members m ON m.id = pc.member_id
     WHERE e.work_id = $1 AND pc.removed_at IS NULL AND pc.member_id IS DISTINCT FROM $2 AND ${SENDER_OK}
       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ${OPEN_SQL})
       AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open' AND o.member_id IS DISTINCT FROM $2)
     ORDER BY pc.posted_at, pc.id LIMIT 10`, [workId, memberId]);
  const waiting = one(await db.query(`SELECT count(*)::int AS n FROM wishes WHERE work_id = $1 AND member_id IS DISTINCT FROM $2`, [workId, memberId])).n;
  return {
    known: true, workId, copiesFree: others, waiting, onWishList: !!mine, place: mine ? await placeInLine(db, memberId, workId) : null,
    openRequest: req ? { id: num(req.id), status: req.status } : null,
    holders: holders.map((h) => ({ name: h.name, since: h.joined_on ? new Date(h.joined_on).getUTCFullYear() : null, note: h.condition_note, format: h.format,
      home: [h.home_smoke_free === true && 'smoke-free home', h.home_smoke_free === false && 'smoker in the home', h.home_pet_free === true && 'pet-free home', h.home_pet_free === false && 'pets in the home'].filter(Boolean) })),
  };
}

/** Directed Delivery is for Standard and Limited members (club rules: Standard yes, Limited yes, A la Carte no). */
export const directedFor = (level) => DIRECTED_DELIVERY.levels.includes(level);

/**
 * Order a free copy of this book that isn't the member's own. Standard and Limited members get Directed Delivery: the
 * request goes to the closest, quickest-to-answer sender with the best sending record. A la Carte (or `directed: false`)
 * gets the copy posted first.
 */
export async function orderByIsbn(db, memberId, isbn, now = new Date(), { note = null, directed = true } = {}) {
  const workId = await workForIsbn(db, isbn);
  if (!workId) throw new ClubError('copy_gone', 409);
  const free = await db.query(
    `SELECT pc.id, pc.member_id, pc.posted_at FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
     WHERE e.work_id = $1 AND pc.removed_at IS NULL AND pc.member_id <> $2 AND ${SENDER_OK}
       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ${OPEN_SQL})
       AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open' AND o.member_id <> $2)
     ORDER BY pc.posted_at, pc.id`, [workId, memberId]);
  if (!free.length) throw new ClubError('copy_gone', 409);
  const useDirected = directed !== false && directedFor(await membershipOf(db, memberId, now));
  const order = useDirected ? await directedOrder(db, free, memberId) : [num(free[0].id)];
  const out = await requestCopy(db, memberId, order[0], now, null, { note });
  return { ...out, directed: useDirected };
}

/** Books the same sender has free, that a member can still add to a request in its first hour. */
export async function addableCopies(db, memberId, requestId, now = new Date()) {
  const r = one(await db.query(`SELECT sender_id, status, sender_sees_at FROM requests WHERE id = $1 AND requester_id = $2`, [requestId, memberId]));
  if (!r) throw new ClubError('not_found', 404);
  if (r.status !== 'requested' || !r.sender_sees_at || new Date(r.sender_sees_at) <= now) return { open: false, until: null, copies: [] };
  const rows = await db.query(
    `SELECT pc.id, w.title, w.author, e.format FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE pc.member_id = $1 AND pc.removed_at IS NULL AND ${SENDER_OK}
       AND NOT EXISTS (SELECT 1 FROM requests q WHERE q.copy_id = pc.id AND q.status IN ${OPEN_SQL})
       AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open' AND o.member_id <> $2)
       AND NOT EXISTS (SELECT 1 FROM requests m JOIN posted_copies mp ON mp.id = m.copy_id JOIN editions me ON me.isbn = mp.isbn
                       WHERE m.requester_id = $2 AND me.work_id = e.work_id AND m.status IN ${OPEN_SQL})
     ORDER BY w.title LIMIT 50`, [r.sender_id, memberId]);
  return { open: true, until: new Date(r.sender_sees_at).toISOString(), copies: rows.map((c) => ({ id: num(c.id), title: c.title, author: c.author, format: c.format })) };
}

/** Add another of the same sender's books to a request still inside its first hour. */
export async function addToRequest(db, memberId, requestId, copyId, now = new Date()) {
  return requestCopy(db, memberId, copyId, now, null, { addTo: requestId });
}

/**
 * "The requester asked me to cancel this" (Liese's idea): the sender cancels for them. Like staff's requestor cancel, the
 * book stays on the sender's shelf and the request is canceled. Only before the book is mailed. If postage was printed for
 * it, the reply says so: printed postage can't be canceled by a member (fraud), so the sender asks the team for the refund.
 */
export async function senderCancelAtAsk(db, senderId, requestId, now = new Date()) {
  const own = one(await db.query(`SELECT sender_id FROM requests WHERE id = $1`, [requestId]));
  if (!own) throw new ClubError('not_found', 404);
  if (num(own.sender_id) !== senderId) throw new ClubError('not_yours', 403);
  await assertSenderMaySee(db, senderId, requestId, now);
  const label = one(await db.query(
    `SELECT 1 FROM postage_labels l JOIN requests r ON r.id = l.request_id WHERE l.request_id = $1 AND r.sender_id = $2 AND l.status IN ('bought', 'in_transit', 'delivered', 'void_requested')`, [requestId, senderId]));
  const out = await moveRequestTo(db, senderId, requestId, 'canceled_by_requester', now, { requesterAsked: true });
  return { ...out, printedPostage: !!label };
}
