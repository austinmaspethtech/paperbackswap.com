// C28 Staff Desk tools: notes on a member, volunteer roles, book data (edit and merge),
// moderating from the post itself, the Box-O-Books desk and the reports the old admin had.
// Every change writes a staff_actions row (volunteers' changes too) with a reason.
import { ClubError, one, num } from './db.js';
import { toIsbn13 } from './metadata.js';
import { moderate } from './admin.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const who = (p) => `coalesce(${p}.nickname, ${p}.first_name)`;
const log = (q, actorId, action, memberId, target, note) =>
  q.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [actorId, action, memberId, target, note]);
function needNote(note) {
  const n = clean(note, 500);
  if (n.length < 3) throw new ClubError('note_needed');
  return n;
}

export const ROLES = { tour_guide: 'Tour Guide', book_data: 'Book Data volunteer', game_moderator: 'Game Moderator' };
/** The forum Game Moderators look after. */
export const GAMES_FORUM = 'games';

/** { staff, roles: [...] } for a member. */
export async function rolesOf(db, memberId) {
  const m = one(await db.query(`SELECT is_staff FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!m) return { staff: false, roles: [] };
  const roles = (await db.query(`SELECT role FROM volunteer_roles WHERE member_id = $1 ORDER BY role`, [memberId])).map((r) => r.role);
  return { staff: !!m.is_staff, roles };
}

/** Staff always pass; a volunteer passes for their own role. */
export async function requireRole(db, memberId, role) {
  const r = await rolesOf(db, memberId);
  if (r.staff || r.roles.includes(role)) return r;
  throw new ClubError('staff_only', 403);
}

// ---- Notes on a member (staff only; members never see them) ----

export async function memberNotes(db, memberId) {
  const rows = await db.query(
    `SELECT n.id, n.body, n.pinned, n.created_at, ${who('s')} AS by FROM member_notes n JOIN members s ON s.id = n.staff_id
      WHERE n.member_id = $1 AND n.removed_at IS NULL ORDER BY n.pinned DESC, n.id DESC LIMIT 100`, [memberId]);
  return rows.map((r) => ({ id: num(r.id), body: r.body, pinned: r.pinned, by: r.by, at: iso(r.created_at) }));
}

export async function addMemberNote(db, staffId, memberId, body, pinned = false, now = new Date()) {
  const b = clean(body, 2000);
  if (b.length < 3) throw new ClubError('too_short');
  if (!one(await db.query(`SELECT 1 FROM members WHERE id = $1`, [memberId]))) throw new ClubError('not_found', 404);
  const r = one(await db.query(`INSERT INTO member_notes (member_id, staff_id, body, pinned, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [memberId, staffId, b, !!pinned, now]));
  return { noteId: num(r.id) };
}

export async function removeMemberNote(db, staffId, noteId, now = new Date()) {
  const r = one(await db.query(`UPDATE member_notes SET removed_at = $2 WHERE id = $1 AND removed_at IS NULL RETURNING member_id`, [noteId, now]));
  if (!r) throw new ClubError('not_found', 404);
  await log(db, staffId, 'remove_note', num(r.member_id), `note ${noteId}`, 'Removed a staff note');
  return { removed: true };
}

// ---- Volunteer roles ----

export async function volunteers(db) {
  const rows = await db.query(
    `SELECT v.member_id, v.role, v.granted_at, ${who('m')} AS nickname FROM volunteer_roles v JOIN members m ON m.id = v.member_id
      WHERE m.status = 'active' ORDER BY v.role, nickname`);
  return rows.map((r) => ({ memberId: num(r.member_id), role: r.role, name: ROLES[r.role], nickname: r.nickname, since: day(r.granted_at) }));
}

/** Public: the Tour Guides, by nickname, for the Help page. */
export async function tourGuides(db) {
  return (await volunteers(db)).filter((v) => v.role === 'tour_guide').map((v) => ({ nickname: v.nickname, since: v.since }));
}

export async function setRole(db, staffId, memberId, role, on, note, now = new Date()) {
  if (!ROLES[role]) throw new ClubError('bad_request');
  const n = needNote(note);
  return db.tx(async (t) => {
    const m = one(await t.query(`SELECT status FROM members WHERE id = $1`, [memberId]));
    if (!m) throw new ClubError('not_found', 404);
    if (on) {
      if (m.status !== 'active') throw new ClubError('bad_status', 409);
      await t.query(`INSERT INTO volunteer_roles (member_id, role, granted_by, granted_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [memberId, role, staffId, now]);
    } else await t.query(`DELETE FROM volunteer_roles WHERE member_id = $1 AND role = $2`, [memberId, role]);
    await log(t, staffId, on ? 'give_role' : 'end_role', memberId, ROLES[role], n);
    return { role, on: !!on };
  });
}

// ---- Moderating from the post itself ----

/** Who may hide posts in a topic: staff anywhere, Game Moderators in the Games forum. */
export async function canModerateTopic(db, memberId, topicId) {
  if (!memberId) return false;
  const r = await rolesOf(db, memberId);
  if (r.staff) return true;
  if (!r.roles.includes('game_moderator')) return false;
  const f = one(await db.query(`SELECT f.slug FROM forum_topics t JOIN forums f ON f.id = t.forum_id WHERE t.id = $1`, [topicId]));
  return f?.slug === GAMES_FORUM;
}

export async function moderateFromPost(db, actorId, kind, id, hidden, note) {
  const topicId = kind === 'topic' ? id : num(one(await db.query(`SELECT topic_id FROM forum_posts WHERE id = $1`, [id]))?.topic_id);
  if (!topicId) throw new ClubError('not_found', 404);
  if (!(await canModerateTopic(db, actorId, topicId))) throw new ClubError('staff_only', 403);
  return moderate(db, actorId, kind, id, hidden, note);
}

/** Volunteer labels shown beside names in the forums, by member id. */
export async function labelsFor(db, memberIds) {
  if (!memberIds.length) return {};
  const rows = await db.query(`SELECT member_id, role FROM volunteer_roles WHERE member_id = ANY($1::bigint[]) AND role IN ('tour_guide', 'game_moderator')`, [memberIds]);
  const out = {};
  for (const r of rows) (out[num(r.member_id)] ||= []).push(ROLES[r.role]);
  return out;
}

// ---- Book data: find, edit, merge ----

async function workCard(db, workId) {
  const w = one(await db.query(`SELECT id, title, author, genre, series, series_no FROM works WHERE id = $1`, [workId]));
  if (!w) return null;
  const eds = await db.query(
    `SELECT e.isbn, e.format, m.description, m.description_source,
            (SELECT count(*)::int FROM posted_copies pc WHERE pc.isbn = e.isbn AND pc.removed_at IS NULL) AS copies
       FROM editions e LEFT JOIN book_metadata m ON m.isbn = e.isbn WHERE e.work_id = $1 ORDER BY e.isbn`, [workId]);
  const [x] = await db.query(`SELECT (SELECT count(*)::int FROM wishes WHERE work_id = $1) AS wishes, (SELECT count(*)::int FROM reviews WHERE work_id = $1) AS reviews`, [workId]);
  return {
    id: num(w.id), title: w.title, author: w.author, genre: w.genre, series: w.series, seriesNo: w.series_no,
    wishes: x.wishes, reviews: x.reviews,
    editions: eds.map((e) => ({ isbn: e.isbn, format: e.format, copies: e.copies, description: e.description, staffDescription: e.description_source === 'staff' })),
  };
}

/** By ISBN (10 or 13), book number, or words from the title or author. At most 20. */
export async function findBooks(db, q) {
  const s = clean(q, 200);
  if (s.length < 2) return [];
  const isbn = toIsbn13(s);
  let ids;
  if (isbn) ids = (await db.query(`SELECT work_id AS id FROM editions WHERE isbn = $1`, [isbn])).map((r) => num(r.id));
  else if (/^#?\d{1,12}$/.test(s)) ids = (await db.query(`SELECT id FROM works WHERE id = $1`, [Number(s.replace('#', ''))])).map((r) => num(r.id));
  else {
    const like = `%${s.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`;
    ids = (await db.query(`SELECT id FROM works WHERE lower(title) LIKE $1 OR lower(author) LIKE $1 ORDER BY title, id LIMIT 20`, [like])).map((r) => num(r.id));
  }
  const out = [];
  for (const id of ids) out.push(await workCard(db, id));
  return out.filter(Boolean);
}

const FORMATS = ['paperback', 'hardcover', 'audio_cd', 'other'];

/** Fix a book's title, author, genre or series. Book Data volunteers and staff. */
export async function editWork(db, actorId, workId, fields, note) {
  await requireRole(db, actorId, 'book_data');
  const n = needNote(note);
  const w = one(await db.query(`SELECT * FROM works WHERE id = $1`, [workId]));
  if (!w) throw new ClubError('not_found', 404);
  const next = {
    title: fields.title !== undefined ? clean(fields.title, 300) : w.title,
    author: fields.author !== undefined ? clean(fields.author, 300) : w.author,
    genre: fields.genre !== undefined ? clean(fields.genre, 60) || null : w.genre,
    series: fields.series !== undefined ? clean(fields.series, 200) || null : w.series,
    series_no: fields.seriesNo !== undefined ? (fields.seriesNo === '' || fields.seriesNo == null ? null : Number(fields.seriesNo)) : w.series_no,
  };
  if (!next.title || !next.author) throw new ClubError('too_short');
  if (next.series_no != null && !(Number.isInteger(next.series_no) && next.series_no > 0 && next.series_no < 1000)) throw new ClubError('bad_amount');
  const changed = Object.keys(next).filter((k) => (next[k] ?? null) !== (w[k] ?? null));
  if (!changed.length) return { changed: [] };
  await db.tx(async (t) => {
    await t.query(`UPDATE works SET title = $2, author = $3, genre = $4, series = $5, series_no = $6 WHERE id = $1`, [workId, next.title, next.author, next.genre, next.series, next.series_no]);
    await log(t, actorId, 'edit_book', null, `book ${workId}: ${changed.join(', ')}`, n);
  });
  return { changed };
}

/** Fix one edition: its format, a description staff write, or move it to another book (a wrong match). */
export async function editEdition(db, actorId, raw, { format, description, moveToWorkId } = {}, note) {
  await requireRole(db, actorId, 'book_data');
  const n = needNote(note);
  const isbn = toIsbn13(raw) || (/^\d{13}$/.test(String(raw)) ? String(raw) : null);
  const e = isbn && one(await db.query(`SELECT * FROM editions WHERE isbn = $1`, [isbn]));
  if (!e) throw new ClubError('not_found', 404);
  const done = [];
  await db.tx(async (t) => {
    if (format !== undefined && format !== e.format) {
      if (!FORMATS.includes(format)) throw new ClubError('bad_request');
      await t.query(`UPDATE editions SET format = $2 WHERE isbn = $1`, [isbn, format]);
      done.push('format');
    }
    if (description !== undefined) {
      const d = clean(description, 4000);
      if (d) {
        await t.query(
          `INSERT INTO book_metadata (isbn, found, description, description_source, fetched_at) VALUES ($1, true, $2, 'staff', now())
           ON CONFLICT (isbn) DO UPDATE SET description = EXCLUDED.description, description_source = 'staff'`, [isbn, d]);
      } else {
        // Clearing it lets the outside sources fill it in again at the next lookup.
        await t.query(`UPDATE book_metadata SET description = NULL, description_source = NULL, fetched_at = '2000-01-01' WHERE isbn = $1 AND description_source = 'staff'`, [isbn]);
      }
      done.push('description');
    }
    if (moveToWorkId != null && Number(moveToWorkId) !== num(e.work_id)) {
      if (!one(await t.query(`SELECT 1 FROM works WHERE id = $1`, [moveToWorkId]))) throw new ClubError('not_found', 404);
      await t.query(`UPDATE editions SET work_id = $2 WHERE isbn = $1`, [isbn, moveToWorkId]);
      done.push(`moved from book ${num(e.work_id)} to book ${Number(moveToWorkId)}`);
    }
    if (done.length) await log(t, actorId, 'edit_edition', null, `isbn ${isbn}: ${done.join(', ')}`, n);
  });
  return { changed: done };
}

/**
 * Merge two records of the same book: editions, wishes (each member keeps their earliest place in line),
 * reviews, lists and everything else that points at the book move to `keepId`; `mergeId` is deleted.
 * Where a member had both, the copy on the kept book stays and the other is dropped (counted in the log).
 */
export async function mergeWorks(db, actorId, keepId, mergeId, note) {
  await requireRole(db, actorId, 'book_data');
  const n = needNote(note);
  keepId = Number(keepId); mergeId = Number(mergeId);
  if (!Number.isInteger(keepId) || !Number.isInteger(mergeId) || keepId === mergeId) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const both = await t.query(`SELECT id, genre, series, series_no FROM works WHERE id = ANY($1::bigint[]) FOR UPDATE`, [[keepId, mergeId]]);
    if (both.length !== 2) throw new ClubError('not_found', 404);
    const gone = both.find((w) => num(w.id) === mergeId);
    const dropped = {};
    // Wishes: one per member; the earlier date wins so nobody loses their place in line.
    await t.query(
      `UPDATE wishes k SET added_at = LEAST(k.added_at, m.added_at), auto_request = k.auto_request OR m.auto_request
         FROM wishes m WHERE k.work_id = $1 AND m.work_id = $2 AND m.member_id = k.member_id`, [keepId, mergeId]);
    dropped.wishes = (await t.query(
      `DELETE FROM wishes WHERE work_id = $2 AND member_id IN (SELECT member_id FROM wishes WHERE work_id = $1) RETURNING id`, [keepId, mergeId])).length;
    // Other one-per-member (or one-per-haul) rows.
    const dupes = [
      ['reviews', 'member_id'], ['member_lists', 'member_id, list'], ['parked_wishes', 'member_id'], ['haul_books', 'haul_id'],
    ];
    for (const [table, cols] of dupes) {
      const c = cols.split(', ');
      const match = c.map((x) => `d.${x} = k.${x}`).join(' AND ');
      dropped[table] = (await t.query(
        `DELETE FROM ${table} d WHERE d.work_id = $2 AND EXISTS (SELECT 1 FROM ${table} k WHERE k.work_id = $1 AND ${match}) RETURNING 1`, [keepId, mergeId])).length;
    }
    // Everything that points at a book moves, whatever table it's in.
    const refs = await t.query(
      `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype = 'f' AND c.confrelid = 'works'::regclass`);
    const moved = {};
    for (const r of refs) {
      if (!/^[a-z_."]+$/.test(r.tbl) || !/^[a-z_]+$/.test(r.col)) continue;
      moved[r.tbl] = (await t.query(`UPDATE ${r.tbl} SET ${r.col} = $1 WHERE ${r.col} = $2 RETURNING 1`, [keepId, mergeId])).length;
    }
    await t.query(`UPDATE works SET genre = coalesce(genre, $2), series = coalesce(series, $3), series_no = coalesce(series_no, $4) WHERE id = $1`,
      [keepId, gone.genre, gone.series, gone.series_no]);
    await t.query(`DELETE FROM works WHERE id = $1`, [mergeId]);
    const lost = Object.entries(dropped).filter(([, v]) => v).map(([k, v]) => `${v} duplicate ${k.replace('_', ' ')}`);
    await log(t, actorId, 'merge_books', null, `book ${mergeId} into ${keepId}${lost.length ? ` (dropped ${lost.join(', ')})` : ''}`, n);
    return { keepId, mergedId: mergeId, moved, dropped };
  });
}

// ---- Box-O-Books desk ----

/** Listings still waiting for an offer, trades gone quiet, and possible matches between waiting boxes. */
export async function boxDesk(db, now = new Date()) {
  const listings = await db.query(
    `SELECT l.id, l.title, l.book_count, l.created_at, l.member_id, ${who('m')} AS by,
            (SELECT count(*)::int FROM box_trades t WHERE t.listing_id = l.id AND t.status IN ('offered', 'accepted', 'complete')) AS offers
       FROM box_listings l JOIN members m ON m.id = l.member_id WHERE l.status = 'open' ORDER BY l.created_at LIMIT 200`);
  const waiting = listings.filter((l) => l.offers === 0).map((l) => ({
    id: num(l.id), title: l.title, books: l.book_count, by: l.by, memberId: num(l.member_id),
    days: Math.floor((now - new Date(l.created_at)) / 864e5),
  }));
  // A match: two waiting boxes from different members. Each box is suggested at most once.
  const used = new Set();
  const matches = [];
  for (const a of waiting) {
    if (used.has(a.id)) continue;
    const b = waiting.find((x) => x.id !== a.id && !used.has(x.id) && x.memberId !== a.memberId);
    if (!b) continue;
    used.add(a.id); used.add(b.id);
    matches.push({ a, b });
  }
  const quiet = await db.query(
    `SELECT t.id, t.status, t.created_at, t.nudged_at, t.owner_mailed_at, t.offerer_mailed_at, l.title,
            ${who('o')} AS owner, ${who('f')} AS offerer
       FROM box_trades t JOIN box_listings l ON l.id = t.listing_id JOIN members o ON o.id = t.owner_id JOIN members f ON f.id = t.offerer_id
      WHERE (t.status = 'offered' AND t.created_at < $1::timestamptz - interval '7 days')
         OR (t.status = 'accepted' AND t.created_at < $1::timestamptz - interval '21 days')
      ORDER BY t.created_at LIMIT 100`, [now]);
  return {
    waiting, matches,
    quiet: quiet.map((t) => ({
      id: num(t.id), status: t.status, listing: t.title, owner: t.owner, offerer: t.offerer,
      days: Math.floor((now - new Date(t.created_at)) / 864e5), nudged: day(t.nudged_at),
      ownerMailed: !!t.owner_mailed_at, offererMailed: !!t.offerer_mailed_at,
    })),
  };
}

/** Email both sides of a quiet trade. Once a week at most. */
export async function nudgeTrade(db, staffId, tradeId, note, now = new Date()) {
  const n = clean(note, 500) || null;
  return db.tx(async (t) => {
    const r = one(await t.query(
      `SELECT t.*, l.title FROM box_trades t JOIN box_listings l ON l.id = t.listing_id WHERE t.id = $1 FOR UPDATE`, [tradeId]));
    if (!r || !['offered', 'accepted'].includes(r.status)) throw new ClubError('bad_status', 409);
    if (r.nudged_at && now - new Date(r.nudged_at) < 7 * 864e5) throw new ClubError('too_soon', 409);
    const owner = r.status === 'offered' ? 'Someone made an offer on your box. Please accept or decline it.' : (r.owner_mailed_at ? null : 'Please mail your box, then mark it mailed.');
    const offerer = r.status === 'offered' ? null : (r.offerer_mailed_at ? null : 'Please mail your box, then mark it mailed.');
    const notes = [[r.owner_id, owner], [r.offerer_id, offerer]];
    let sent = 0;
    for (const [memberId, step] of notes) {
      if (r.status === 'offered' && memberId === r.offerer_id) continue; // the offer is waiting on the owner
      await t.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'box_nudge', $2)`, [memberId, JSON.stringify({ listing: r.title, step, note: n })]);
      sent++;
    }
    await t.query(`UPDATE box_trades SET nudged_at = $2 WHERE id = $1`, [tradeId, now]);
    await log(t, staffId, 'box_nudge', num(r.owner_id), `box trade ${tradeId}`, n || 'Checked in on a quiet trade');
    return { sent };
  });
}

/** Tell the owners of two waiting boxes about each other. */
export async function suggestBoxMatch(db, staffId, aId, bId) {
  const rows = await db.query(
    `SELECT l.id, l.title, l.member_id, ${who('m')} AS by FROM box_listings l JOIN members m ON m.id = l.member_id
      WHERE l.id = ANY($1::bigint[]) AND l.status = 'open'`, [[aId, bId]]);
  if (rows.length !== 2 || rows[0].member_id === rows[1].member_id) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    for (const [x, y] of [[rows[0], rows[1]], [rows[1], rows[0]]]) {
      await t.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'box_match', $2)`, [x.member_id, JSON.stringify({ mine: x.title, other: y.title, otherBy: y.by })]);
    }
    await log(t, staffId, 'box_match', num(rows[0].member_id), `box ${aId} and box ${bId}`, 'Suggested a Box-O-Books match');
    return { sent: 2 };
  });
}

// ---- Reports, as the old admin had them ----

export async function reports(db, now = new Date()) {
  const since30 = new Date(now - 30 * 864e5), since90 = new Date(now - 90 * 864e5);
  const revenue = await db.query(
    `SELECT item, count(*)::int AS n, coalesce(sum(total_cents), 0)::bigint AS cents, coalesce(sum(fee_cents), 0)::bigint AS fees
       FROM payments WHERE status IN ('paid', 'refunded') AND paid_at >= $1 AND method <> 'pbs_money' GROUP BY item ORDER BY cents DESC`, [since30]);
  const [refunds] = await db.query(`SELECT count(*)::int AS n, coalesce(sum(coalesce(refunded_cents, total_cents)), 0)::bigint AS cents FROM payments WHERE status = 'refunded' AND refunded_at >= $1`, [since30]);
  const [held] = await db.query(
    `SELECT coalesce(sum(amount) FILTER (WHERE kind = 'money_cents'), 0)::bigint AS money,
            coalesce(sum(amount) FILTER (WHERE kind = 'credit'), 0)::bigint AS credits,
            coalesce(sum(amount) FILTER (WHERE kind = 'free_swap'), 0)::bigint AS free_swaps FROM ledger_entries`);
  const outcomes = await db.query(
    `SELECT status::text AS status, count(*)::int AS n FROM requests WHERE requested_at >= $1 GROUP BY status ORDER BY n DESC`, [since90]);
  const monthly = await db.query(
    `SELECT to_char(date_trunc('month', closed_at), 'YYYY-MM') AS month, count(*)::int AS n FROM requests
      WHERE status IN ('received', 'received_with_problem') AND closed_at >= $1 GROUP BY 1 ORDER BY 1`, [new Date(now - 183 * 864e5)]);
  const [mail] = await db.query(
    `SELECT round(avg(extract(epoch FROM closed_at - mailed_at) / 86400)::numeric, 1) AS days FROM requests
      WHERE status IN ('received', 'received_with_problem') AND closed_at >= $1 AND mailed_at IS NOT NULL`, [since90]);
  const [club] = await db.query(
    `SELECT (SELECT count(*)::int FROM members WHERE joined_on >= $1::date) AS new_members,
            (SELECT count(*)::int FROM posted_copies WHERE posted_at >= $1) AS books_posted,
            (SELECT count(*)::int FROM wishes) AS wishes,
            (SELECT count(*)::int FROM support_tickets WHERE status = 'open' AND kind = 'problem') AS open_problems`, [since30]);
  const total = outcomes.reduce((s, o) => s + o.n, 0);
  return {
    asOf: iso(now),
    revenue30: { lines: revenue.map((r) => ({ item: r.item, count: r.n, cents: num(r.cents), feeCents: num(r.fees) })), totalCents: revenue.reduce((s, r) => s + num(r.cents), 0), refunds: { count: refunds.n, cents: num(refunds.cents) } },
    held: { moneyCents: num(held.money), credits: num(held.credits), freeSwaps: num(held.free_swaps) },
    outcomes90: { total, lines: outcomes.map((o) => ({ status: o.status, count: o.n, share: total ? Math.round((o.n / total) * 100) : 0 })) },
    swapsByMonth: monthly.map((m) => ({ month: m.month, count: m.n })),
    mailDays: mail.days == null ? null : Number(mail.days),
    club30: { newMembers: club.new_members, booksPosted: club.books_posted, wishes: club.wishes, openProblems: club.open_problems },
  };
}
