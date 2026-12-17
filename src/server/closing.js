// "Close my account" (launch item C10). The member sees exactly what they leave behind first:
// Book Credits, PBS Money and Free Swaps aren't refunded, books come off the Bookshelf, and the
// Wish List is set aside. Swaps in progress must be finished first, so nobody is left waiting for a book.
// Nothing is deleted: the ledger and history stay for the club's records, and staff can reopen the
// account from the Staff Desk (status back to active) if the member changes their mind.
import { ClubError, one, num } from './db.js';
import { balances } from './club.js';
import { verifyPassword } from './passwords.js';
import { LIMITS, limit } from './human.js';

/** What closing would mean for this member right now. */
export async function closingPreview(db, memberId) {
  const m = one(await db.query(`SELECT password_hash, password_scheme FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!m) throw new ClubError('not_a_member', 403);
  const q = async (sql) => one(await db.query(sql, [memberId])).n;
  const [toMail, onTheWay, boxTrades, marketOrders, shelf, wishes] = await Promise.all([
    q(`SELECT count(*)::int AS n FROM requests WHERE sender_id = $1 AND (status = 'accepted' OR (status = 'requested' AND (sender_sees_at IS NULL OR sender_sees_at <= now())))`),
    q(`SELECT count(*)::int AS n FROM requests WHERE (requester_id = $1 AND status IN ('requested', 'accepted', 'mailed')) OR (sender_id = $1 AND status = 'mailed')`),
    q(`SELECT count(*)::int AS n FROM box_trades WHERE (owner_id = $1 OR offerer_id = $1) AND status = 'accepted'`),
    q(`SELECT count(*)::int AS n FROM market_orders WHERE member_id = $1 AND status = 'placed'`),
    q(`SELECT count(*)::int AS n FROM posted_copies WHERE member_id = $1 AND removed_at IS NULL`),
    q(`SELECT count(*)::int AS n FROM wishes WHERE member_id = $1`),
  ]);
  const blockers = [];
  if (toMail) blockers.push({ kind: 'to_mail', count: toMail });
  if (onTheWay) blockers.push({ kind: 'on_the_way', count: onTheWay });
  if (boxTrades) blockers.push({ kind: 'box_trades', count: boxTrades });
  if (marketOrders) blockers.push({ kind: 'market_orders', count: marketOrders });
  return {
    leftBehind: await balances(db, memberId),
    shelf, wishes, blockers,
    canClose: blockers.length === 0,
    needsPassword: !!m.password_hash && m.password_scheme === 'scrypt',
  };
}

/**
 * Close the account. body = { confirm: 'CLOSE', password?, leftBehind: { credits, moneyCents, freeSwaps }, reason? }
 * leftBehind must match what the member was shown, so balances that changed in between get a fresh warning.
 */
export async function closeAccount(db, mailer, memberId, body = {}, now = new Date()) {
  await limit(db, 'close:member', memberId, LIMITS.closePerMember, now);
  if (String(body.confirm || '').trim().toUpperCase() !== 'CLOSE') throw new ClubError('type_close');
  const p = await closingPreview(db, memberId);
  if (!p.canClose) throw new ClubError('swaps_open', 409);
  const lb = body.leftBehind || {};
  if (num(lb.credits) !== p.leftBehind.credits || num(lb.moneyCents) !== p.leftBehind.moneyCents || num(lb.freeSwaps) !== p.leftBehind.freeSwaps) {
    throw new ClubError('balances_changed', 409);
  }
  if (p.needsPassword) {
    const m = one(await db.query(`SELECT password_hash, password_scheme FROM members WHERE id = $1`, [memberId]));
    if ((await verifyPassword(m.password_scheme, m.password_hash, String(body.password ?? ''))) !== 'ok') throw new ClubError('bad_current_password');
  }
  const reason = String(body.reason ?? '').replace(/\r/g, '').trim().slice(0, 500) || null;
  await db.tx(async (t) => {
    const m = one(await t.query(`SELECT id FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [memberId]));
    if (!m) throw new ClubError('not_a_member', 403);
    // Re-check inside the lock: a request may have arrived a moment ago.
    const busy = one(await t.query(
      `SELECT 1 FROM requests WHERE (sender_id = $1 OR requester_id = $1) AND status IN ('requested', 'accepted', 'mailed') LIMIT 1`, [memberId]));
    if (busy) throw new ClubError('swaps_open', 409);
    // Offers of this member's books, and offers made to this member, close now.
    await t.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2
                   WHERE status = 'open' AND (member_id = $1 OR copy_id IN (SELECT id FROM posted_copies WHERE member_id = $1))`, [memberId, now]);
    await t.query(`UPDATE posted_copies SET removed_at = $2 WHERE member_id = $1 AND removed_at IS NULL`, [memberId, now]);
    // Wishes are kept but on hold, so they come back in place if staff reopen the account.
    await t.query(`UPDATE wishes SET on_hold = true WHERE member_id = $1`, [memberId]);
    await t.query(`UPDATE box_listings SET status = 'withdrawn' WHERE member_id = $1 AND status = 'open'`, [memberId]);
    await t.query(`UPDATE box_trades SET status = 'withdrawn' WHERE (owner_id = $1 OR offerer_id = $1) AND status = 'offered'`, [memberId]);
    await t.query(`UPDATE members SET status = 'closed', closed_at = $2, close_reason = $3 WHERE id = $1`, [memberId, now, reason]);
    await t.query(`DELETE FROM sessions WHERE member_id = $1`, [memberId]);
  });
  await mailer.send({ memberId, template: 'account_closed', data: { leftBehind: p.leftBehind } });
  return { closed: true };
}
