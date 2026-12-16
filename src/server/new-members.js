// New members to review (Liese's review, Dec 16): one account per person. Each new account waits on
// the Staff Desk with the signs that it may belong to someone who already has one. Staff approve it,
// approve it as an exception (a school library run by a member, for example), or close it as a
// duplicate and move its books, wishes and balances to the account the person already has.
// Welcome Credits wait until the account is cleared (rewards.maybeGiveWelcomeCredits). No ID checks.
import { ClubError, one, num } from './db.js';
import { balances } from './club.js';
import { maybeGiveWelcomeCredits } from './rewards.js';

const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// How strongly each sign points at one person. The network is weak on its own (families, libraries,
// offices and phone networks share addresses), so it never decides anything by itself.
export const SIGNS = {
  same_address: { strength: 3, words: 'Same mailing address' },
  same_card: { strength: 3, words: 'Paid with the same card' },
  similar_address: { strength: 2, words: 'Same ZIP and house number' },
  same_name: { strength: 2, words: 'Same first and last name' },
  name_zip: { strength: 2, words: 'Same last name and ZIP' },
  email_pattern: { strength: 2, words: 'Email looks like the same person (e.g. jane.doe+2, janedoe7)' },
  same_network: { strength: 1, words: 'Joined from the same network (weak on its own)' },
};

// Address key: letters and digits of line 1 plus the 5-digit ZIP ("12 Oak St." = "12 oak st").
const ADDR = (x) => `(lower(regexp_replace(${x}.line1, '[^A-Za-z0-9]', '', 'g')) || left(${x}.zip, 5))`;
const HOUSE = (x) => `substring(${x}.line1 from '^\\s*(\\d+)')`;
// Email key: the part before @, lowercased, without a +tag, dots or trailing digits.
const EMAIL_KEY = (x) => `regexp_replace(regexp_replace(split_part(split_part(lower(${x}.email), '@', 1), '+', 1), '\\.', '', 'g'), '\\d+$', '')`;

/** Other members who share a sign with this one, strongest first. */
export async function duplicateSigns(db, memberId) {
  const rows = await db.query(
    `WITH me AS (SELECT m.*, a.line1, a.zip FROM members m LEFT JOIN member_addresses a ON a.member_id = m.id WHERE m.id = $1),
     others AS (SELECT o.*, b.line1, b.zip FROM members o LEFT JOIN member_addresses b ON b.member_id = o.id WHERE o.id <> $1),
     signs AS (
       SELECT o.id, 'same_address' AS sign FROM me, others o WHERE me.line1 IS NOT NULL AND o.line1 IS NOT NULL AND ${ADDR('o')} = ${ADDR('me')}
       UNION SELECT o.id, 'similar_address' FROM me, others o
         WHERE left(o.zip, 5) = left(me.zip, 5) AND ${HOUSE('o')} = ${HOUSE('me')} AND ${ADDR('o')} <> ${ADDR('me')}
       UNION SELECT o.id, 'same_name' FROM me, others o WHERE lower(trim(o.first_name)) = lower(trim(me.first_name)) AND lower(trim(o.last_name)) = lower(trim(me.last_name))
       UNION SELECT o.id, 'name_zip' FROM me, others o WHERE lower(trim(o.last_name)) = lower(trim(me.last_name)) AND left(o.zip, 5) = left(me.zip, 5)
         AND lower(trim(o.first_name)) <> lower(trim(me.first_name))
       UNION SELECT o.id, 'email_pattern' FROM me, others o WHERE length(${EMAIL_KEY('me')}) >= 4 AND ${EMAIL_KEY('o')} = ${EMAIL_KEY('me')}
       UNION SELECT DISTINCT p2.member_id, 'same_card' FROM payments p1 JOIN stripe_cards c1 ON c1.payment_intent = p1.provider_payment
         JOIN stripe_cards c2 ON c2.card_fingerprint = c1.card_fingerprint JOIN payments p2 ON p2.provider_payment = c2.payment_intent
         WHERE p1.member_id = $1 AND p2.member_id <> $1
       UNION SELECT o.id, 'same_network' FROM me, others o WHERE me.join_net_hash IS NOT NULL AND o.join_net_hash = me.join_net_hash
     )
     SELECT s.id, array_agg(DISTINCT s.sign) AS signs, o.nickname, o.first_name, o.last_name, o.email, o.status, o.joined_on, o.review_status,
            a.city, a.state
       FROM signs s JOIN members o ON o.id = s.id LEFT JOIN member_addresses a ON a.member_id = o.id
      GROUP BY s.id, o.nickname, o.first_name, o.last_name, o.email, o.status, o.joined_on, o.review_status, a.city, a.state`, [memberId]);
  return rows.map((r) => {
    const signs = (Array.isArray(r.signs) ? r.signs : String(r.signs).replace(/[{}]/g, '').split(',')).filter(Boolean);
    return {
      id: num(r.id), nickname: r.nickname, name: `${r.first_name} ${r.last_name}`, email: r.email, status: r.status,
      joinedOn: day(r.joined_on), place: r.city ? `${r.city}, ${r.state}` : null, underReview: r.review_status === 'pending',
      signs: signs.map((k) => ({ key: k, words: SIGNS[k]?.words || k })),
      score: signs.reduce((t, k) => t + (SIGNS[k]?.strength || 0), 0),
    };
  }).sort((a, b) => b.score - a.score || a.id - b.id);
}

/** The queue: new accounts waiting for a look, oldest first, each with its likely matches. */
export async function reviewQueue(db, { limit = 50 } = {}) {
  const rows = await db.query(
    `SELECT m.id, m.nickname, m.first_name, m.last_name, m.email, m.created_at, m.chosen_level, a.city, a.state
       FROM members m LEFT JOIN member_addresses a ON a.member_id = m.id
      WHERE m.review_status = 'pending' AND m.status = 'active' ORDER BY m.created_at, m.id LIMIT $1`, [Math.min(Number(limit) || 50, 200)]);
  const out = [];
  for (const r of rows) {
    const matches = (await duplicateSigns(db, num(r.id))).slice(0, 10);
    out.push({
      id: num(r.id), nickname: r.nickname, name: `${r.first_name} ${r.last_name}`, email: r.email, joined: day(r.created_at),
      level: r.chosen_level, place: r.city ? `${r.city}, ${r.state}` : null, matches,
      // Strongest single match: 0 nothing found, 1-2 worth a glance, 3+ look closely.
      score: matches[0]?.score || 0,
    });
  }
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM members WHERE review_status = 'pending' AND status = 'active'`);
  return { waiting: n, members: out };
}

const log = (q, staffId, action, memberId, target, note) =>
  q.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [staffId, action, memberId, target, note]);

/**
 * action 'approve': fine, nothing to worry about. 'exception': a second account staff allow (say why).
 * 'duplicate': close this account; keepId is the person's existing account (reopened if it was closed).
 * With move: true its Bookshelf, Wish List and balances go to the kept account.
 */
export async function decideNewMember(db, staffId, memberId, body = {}, now = new Date()) {
  const note = clean(body.note, 500);
  if (note.length < 3) throw new ClubError('note_needed');
  const m = one(await db.query(`SELECT id, review_status, status, nickname FROM members WHERE id = $1`, [memberId]));
  if (!m) throw new ClubError('not_found', 404);
  if (m.review_status !== 'pending' || m.status !== 'active') throw new ClubError('already_reviewed', 409);

  if (body.action === 'approve' || body.action === 'exception') {
    const to = body.action === 'approve' ? 'cleared' : 'exception';
    await db.query(`UPDATE members SET review_status = $2, reviewed_at = $3, reviewed_by = $4, review_note = $5 WHERE id = $1`, [memberId, to, now, staffId, note]);
    await log(db, staffId, `new_member_${to}`, memberId, m.nickname, note);
    // The Welcome Credits may have been waiting only for this.
    const w = await maybeGiveWelcomeCredits(db, memberId, now);
    return { status: to, welcomeCredits: !!w.given };
  }
  if (body.action !== 'duplicate') throw new ClubError('bad_status');
  const keepId = Math.trunc(Number(body.keepId));
  if (!keepId || keepId === memberId) throw new ClubError('keep_which');
  const moved = await db.tx(async (t) => {
    const keep = one(await t.query(`SELECT id, status FROM members WHERE id = $1 FOR UPDATE`, [keepId]));
    if (!keep) throw new ClubError('keep_which');
    const open = one(await t.query(`SELECT count(*)::int AS n FROM requests WHERE (requester_id = $1 OR sender_id = $1) AND status IN ('requested', 'accepted', 'mailed')`, [memberId]));
    if (open.n) throw new ClubError('has_open_swaps', 409);
    let books = 0, wishes = 0, credits = 0, moneyCents = 0, freeSwaps = 0;
    if (body.move) {
      books = (await t.query(`UPDATE posted_copies SET member_id = $2 WHERE member_id = $1 AND removed_at IS NULL RETURNING id`, [memberId, keepId])).length;
      wishes = (await t.query(
        `UPDATE wishes w SET member_id = $2 WHERE w.member_id = $1 AND NOT EXISTS (SELECT 1 FROM wishes k WHERE k.member_id = $2 AND k.work_id = w.work_id) RETURNING id`,
        [memberId, keepId])).length;
      const b = await balances(t, memberId);
      for (const [kind, amt] of [['credit', b.credits], ['money_cents', b.moneyCents], ['free_swap', b.freeSwaps]]) {
        if (amt > 0) {
          await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, created_at) VALUES ($1, $2, $3, 'duplicate_merge', $4), ($5, $2, $6, 'duplicate_merge', $4)`,
            [memberId, kind, -amt, now, keepId, amt]);
        }
      }
      ({ credits, moneyCents, freeSwaps } = b);
    }
    await t.query(`UPDATE members SET status = 'closed', closed_at = $2, close_reason = 'duplicate account', review_status = 'duplicate', reviewed_at = $2, reviewed_by = $3, review_note = $4, duplicate_of = $5 WHERE id = $1`,
      [memberId, now, staffId, note, keepId]);
    await t.query(`DELETE FROM sessions WHERE member_id = $1`, [memberId]);
    // A former member coming back: their old account opens again.
    const reopened = keep.status === 'closed';
    if (reopened) await t.query(`UPDATE members SET status = 'active', closed_at = NULL, close_reason = NULL WHERE id = $1`, [keepId]);
    await log(t, staffId, 'new_member_duplicate', memberId, `kept member ${keepId}`, note);
    return { books, wishes, credits: Math.max(0, credits), moneyCents: Math.max(0, moneyCents), freeSwaps: Math.max(0, freeSwaps), reopened };
  });
  return { status: 'duplicate', keptId: keepId, ...moved };
}
