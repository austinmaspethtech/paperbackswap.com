// Sample swaps for the test site: every Sample member gets books in every state (on the way to them,
// to mail, waiting for an answer, requests to answer, and a few received), so testers always have
// something to click. Staff can replay it from the Staff Desk ("Reset sample data").
//
// Only Sample testers (@example.test) are touched: swaps between two Sample members are cleared and
// made again, and each Sample member's credits, PBS Money and Free Swaps go back to their starting
// numbers. Refuses after the Sample data has been removed for the real import (C19).
import { requestCopy, moveRequestTo, balances } from './club.js';
import { sampleRemoved } from './sample-removal.js';
import { num } from './db.js';
import { AVAILABLE } from './wish-check.js';

/** The Sample testers and their starting numbers. scripts/seed-sample.mjs creates them. */
export const SAMPLE_MEMBERS = [
  { email: 'sample-reader@example.test', first: 'Rosa', last: 'Reader', level: 'standard', credits: 5, moneyCents: 300, city: 'Macon', state: 'GA' },
  { email: 'sample-limited@example.test', first: 'Lee', last: 'Limited', level: 'limited', credits: 3, freeSwaps: 30, moneyCents: 99, city: 'Dayton', state: 'OH' },
  { email: 'sample-sender@example.test', first: 'Sam', last: 'Sender', level: 'standard', credits: 2, city: 'Boise', state: 'ID' },
  { email: 'sample-shelf@example.test', first: 'Shelby', last: 'Shelf', level: 'standard', credits: 1, city: 'Tulsa', state: 'OK' },
  { email: 'sample-alacarte@example.test', first: 'Al', last: 'Carte', level: 'alacarte', credits: 2, moneyCents: 500, city: 'Fresno', state: 'CA' },
  { email: 'sample-staff@example.test', first: 'Stella', last: 'Staff', level: 'standard', staff: true, city: 'Atlanta', state: 'GA' },
];

export const SWAP_COPY_NOTE = 'Sample swap copy';
const RESET_REASON = 'sample_reset_balance';
const SAMPLE_SQL = `LIKE '%@example.test'`;
const daysAgo = (now, d) => new Date(now.getTime() - d * 864e5);

// What each Sample member gets as the requester (the partner is the next Sample member in the list).
// Rosa, the main tester, gets the most: three on the way (one from her Wish List), two received.
const PLAN = {
  'sample-reader@example.test': { onTheWay: 3, wishedOnTheWay: 1, waiting: 1, received: 2 },
  default: { onTheWay: 1, wishedOnTheWay: 1, waiting: 1, received: 1 },
};
// What each Sample member gets as the sender: books to mail, and requests to answer.
const SENDS = { 'sample-reader@example.test': { toMail: 2, toAnswer: 1 }, default: { toMail: 1, toAnswer: 1 } };

/** Delete rows of `table` with these ids, and everything that points at them first. */
async function purge(t, table, ids, seen = new Set()) {
  if (!ids.length) return;
  const refs = await t.query(
    `SELECT cl.relname AS tbl, a.attname AS col,
            EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.conrelid AND x.attname = 'id' AND NOT x.attisdropped) AS has_id
       FROM pg_constraint c
       JOIN pg_class cl ON cl.oid = c.conrelid
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.confrelid = $1::regclass AND array_length(c.conkey, 1) = 1`, [table]);
  for (const r of refs) {
    if (r.tbl === table) { // a copy that came from a deleted copy keeps going; it just forgets where from
      await t.query(`UPDATE "${r.tbl}" SET "${r.col}" = NULL WHERE "${r.col}" = ANY($1::bigint[])`, [ids]);
      continue;
    }
    const key = `${r.tbl}.${r.col}`;
    if (seen.has(key)) continue;
    if (r.has_id) {
      const kids = (await t.query(`SELECT id FROM "${r.tbl}" WHERE "${r.col}" = ANY($1::bigint[])`, [ids])).map((x) => num(x.id));
      await purge(t, r.tbl, kids, new Set([...seen, key]));
    } else {
      await t.query(`DELETE FROM "${r.tbl}" WHERE "${r.col}" = ANY($1::bigint[])`, [ids]);
    }
  }
  await t.query(`DELETE FROM "${table}" WHERE id = ANY($1::bigint[])`, [ids]);
}

/** Clear swaps between Sample members (and the Sample swap copies), and the balance corrections. */
async function clearSampleSwaps(db) {
  return db.tx(async (t) => {
    const reqs = (await t.query(
      `SELECT r.id FROM requests r JOIN members a ON a.id = r.requester_id JOIN members b ON b.id = r.sender_id
        WHERE a.email ${SAMPLE_SQL} AND b.email ${SAMPLE_SQL}`)).map((r) => num(r.id));
    await purge(t, 'requests', reqs);
    const copies = (await t.query(
      `SELECT pc.id FROM posted_copies pc JOIN members m ON m.id = pc.member_id
        WHERE pc.condition_note = $1 AND m.email ${SAMPLE_SQL}`, [SWAP_COPY_NOTE])).map((r) => num(r.id));
    await purge(t, 'posted_copies', copies);
    await t.query(`DELETE FROM ledger_entries l USING members m WHERE m.id = l.member_id AND m.email ${SAMPLE_SQL} AND l.reason = $1`, [RESET_REASON]);
    await t.query(`UPDATE members SET vacation_hold = false, shelf_hold = false WHERE email ${SAMPLE_SQL}`);
    return { swaps: reqs.length, copies: copies.length };
  });
}

/** Bring a member's credits, PBS Money and Free Swaps to the given numbers with one correction each. */
async function setBalances(db, memberId, want) {
  const b = await balances(db, memberId);
  for (const [kind, have, target] of [['credit', b.credits, want.credits || 0], ['money_cents', b.moneyCents, want.moneyCents || 0], ['free_swap', b.freeSwaps, want.freeSwaps || 0]]) {
    const diff = target - Number(have || 0);
    if (diff) await db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, $2, $3, $4)`, [memberId, kind, diff, RESET_REASON]);
  }
}

/**
 * Clear the Sample swaps and make them again. Returns what was made, or { reset: false, reason }.
 * `now` sets the dates (books mailed a few days ago, received last month).
 */
export async function resetSampleSwaps(db, now = new Date()) {
  if (await sampleRemoved(db)) return { reset: false, reason: 'sample_removed' };
  const rows = await db.query(`SELECT id, email FROM members WHERE email = ANY($1::text[]) AND status = 'active'`, [SAMPLE_MEMBERS.map((m) => m.email)]);
  const byEmail = new Map(rows.map((r) => [r.email, num(r.id)]));
  const team = SAMPLE_MEMBERS.filter((m) => byEmail.has(m.email));
  if (team.length < 2) return { reset: false, reason: 'no_sample_members' };
  const cleared = await clearSampleSwaps(db);

  // Plenty of credits and money while the swaps are made; the real starting numbers are set after.
  for (const m of team) await setBalances(db, byEmail.get(m.email), { credits: 40, moneyCents: 5000, freeSwaps: 40 });

  // Books from the catalog, a different one for every swap.
  const editions = (await db.query(
    `SELECT e.isbn, e.work_id FROM editions e JOIN works w ON w.id = e.work_id
      WHERE e.isbn ~ '^97[89]' ORDER BY w.title, e.isbn LIMIT 400`)).map((e) => ({ isbn: e.isbn, workId: num(e.work_id) }));
  // The catalog may be small, so books repeat across members, but never twice for the same member.
  let cursor = 0;
  const had = new Map(); // member id -> work ids they already have a Sample swap for
  const nextBook = (requester, sender) => {
    const mine = had.get(requester) || new Set();
    const theirs = had.get(sender) || new Set();
    for (let tries = 0; tries < editions.length; tries++) {
      const e = editions[cursor++ % editions.length];
      if (mine.has(e.workId) || theirs.has(e.workId)) continue;
      mine.add(e.workId); theirs.add(e.workId);
      had.set(requester, mine); had.set(sender, theirs);
      return e;
    }
    return null;
  };
  const made = { onTheWay: 0, toMail: 0, waiting: 0, received: 0, wished: 0, openWishes: 0 };

  // One swap: a fresh Sample copy on the sender's shelf, requested, then moved along to `stage`.
  async function swap(requester, sender, stage, { wished = false, greatJob = false, recent = false } = {}) {
    const book = nextBook(requester, sender);
    if (!book) return null;
    // `recent`: mailed about 6 hours ago, so the Live Swap Map (a few hours late, last 24 hours) shows it.
    const ago = recent ? [2, 1, 0.25] : { requested: [1], toMail: [3, 2], onTheWay: [9, 8, 5], received: [45, 44, 41, 34] }[stage];
    const [pc] = await db.query(
      `INSERT INTO posted_copies (member_id, isbn, condition_note, posted_at) VALUES ($1, $2, $3, $4) RETURNING id`,
      [sender, book.isbn, SWAP_COPY_NOTE, daysAgo(now, 60)]);
    if (wished) {
      await db.query(`DELETE FROM wishes WHERE member_id = $1 AND work_id = $2`, [requester, book.workId]);
      await db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3)`, [requester, book.workId, daysAgo(now, 120)]);
    }
    const { requestId } = await requestCopy(db, requester, num(pc.id), daysAgo(now, ago[0]), null,
      { note: stage === 'requested' ? 'Sample note: no rush, thank you!' : null });
    if (stage === 'requested') return requestId;
    await moveRequestTo(db, sender, requestId, 'accepted', daysAgo(now, ago[1]));
    if (stage === 'toMail') return requestId;
    await moveRequestTo(db, sender, requestId, 'mailed', daysAgo(now, ago[2]), { note: 'Sample note: happy reading!' });
    if (stage === 'onTheWay') return requestId;
    await moveRequestTo(db, requester, requestId, 'received', daysAgo(now, ago[3]), { greatJob });
    return requestId;
  }

  for (const [i, m] of team.entries()) {
    const me = byEmail.get(m.email);
    const partner = (k) => byEmail.get(team[(i + 1 + k) % team.length].email);
    const p = PLAN[m.email] || PLAN.default;
    const s = SENDS[m.email] || SENDS.default;
    // Books coming to me.
    for (let k = 0; k < p.onTheWay; k++) {
      const wished = k < p.wishedOnTheWay;
      if (await swap(me, partner(k), 'onTheWay', { wished, recent: k === p.onTheWay - 1 })) { made.onTheWay++; if (wished) made.wished++; }
    }
    for (let k = 0; k < p.waiting; k++) if (await swap(me, partner(k + 1), 'requested')) made.waiting++;
    for (let k = 0; k < p.received; k++) if (await swap(me, partner(k), 'received', { greatJob: k === 0 })) made.received++;
    // Books I send (the partner asked for them).
    for (let k = 0; k < s.toMail; k++) if (await swap(partner(k), me, 'toMail')) made.toMail++;
    for (let k = 0; k < s.toAnswer; k++) if (await swap(partner(k + 1), me, 'requested')) made.waiting++;
  }

  // Open wishes nobody can grant yet, so Most wished for, Grant a Special Wish and Unique Wishes
  // have something to show: one book three members want, two that two want, the rest one each.
  const lonely = (await db.query(
    `SELECT w.id FROM works w
      WHERE NOT EXISTS (SELECT 1 FROM editions e JOIN posted_copies pc ON pc.isbn = e.isbn WHERE e.work_id = w.id AND ${AVAILABLE})
      ORDER BY w.title DESC, w.id LIMIT 8`)).map((r) => num(r.id));
  const ids = team.map((m) => byEmail.get(m.email));
  const shape = [3, 2, 2, 1, 1, 1, 1, 1];
  let who = 0;
  for (const [n, workId] of lonely.entries()) {
    let given = 0;
    // Never a book the member already has a Sample swap for.
    for (let tries = 0; tries < ids.length && given < shape[n]; tries++) {
      const id = ids[who++ % ids.length];
      if (had.get(id)?.has(workId)) continue;
      const [w] = await db.query(
        `INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3) ON CONFLICT (member_id, work_id) DO NOTHING RETURNING id`,
        [id, workId, daysAgo(now, 400 - n * 30 - given * 7)]);
      given++;
      if (w) made.openWishes++;
    }
  }

  for (const m of team) await setBalances(db, byEmail.get(m.email), m);
  return { reset: true, cleared, made, members: team.length };
}
