// More feeling: where a copy has traveled (states only), thank-you notes, the Wish Granted moment,
// Club Stories, Meet the Staff, and Your Year in Books. See docs/features/more-feeling.md.
import { ClubError, one, num } from './db.js';
import { sendEmail } from './email.js';
import { THANKS, STORIES, STAFF_PROFILE, cleanText, uniqueInOrder, FIFTY } from '../lib/feeling.js';

const RECEIVED = `('received', 'received_with_problem')`;
const name = (alias = 'm') => `coalesce(${alias}.nickname, ${alias}.first_name)`;
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// ---------- Where a copy has traveled ----------

/**
 * For each copy id: how many homes it has been to and the states it has lived in, oldest first,
 * each state once. Only the two-letter state is ever read; never a city, street or name.
 * { [copyId]: { homes, states: ['MT', 'KS'] } }
 */
export async function copyTravel(db, ids) {
  const list = [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 50);
  if (!list.length) return {};
  const rows = await db.query(
    `WITH RECURSIVE j AS (
       SELECT id AS start, id, came_from, home_state, 0 AS d FROM posted_copies WHERE id = ANY($1::bigint[])
       UNION ALL SELECT j.start, p.id, p.came_from, p.home_state, j.d + 1 FROM posted_copies p JOIN j ON p.id = j.came_from WHERE j.d < 200)
     SELECT start, home_state, d FROM j ORDER BY start, d DESC`, [list]);
  const out = {};
  for (const r of rows) {
    const k = num(r.start);
    out[k] ||= { homes: 0, states: [] };
    out[k].homes += 1;
    if (r.home_state) out[k].states.push(String(r.home_state).trim().toUpperCase());
  }
  for (const k of Object.keys(out)) out[k].states = uniqueInOrder(out[k].states);
  return out;
}

// ---------- Thank-you notes ----------

/**
 * The member who received a book leaves one short note for the member who mailed it.
 * Only for a book that arrived, once per swap, within THANKS.days of it arriving.
 */
export async function sendThanks(db, memberId, requestId, text, now = new Date()) {
  const body = cleanText(text, THANKS.max);
  if (body.length < THANKS.min) throw new ClubError('note_length');
  const r = one(await db.query(`SELECT requester_id, sender_id, status, closed_at FROM requests WHERE id = $1`, [requestId]));
  if (!r || num(r.requester_id) !== memberId) throw new ClubError('not_found', 404);
  if (!['received', 'received_with_problem'].includes(r.status)) throw new ClubError('not_arrived', 409);
  if (r.closed_at && now - new Date(r.closed_at) > THANKS.days * 864e5) throw new ClubError('thanks_too_late', 409);
  const got = await db.query(
    `INSERT INTO thank_notes (request_id, from_id, to_id, body, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (request_id) DO NOTHING RETURNING id`, [requestId, memberId, num(r.sender_id), body, now]);
  if (!got.length) throw new ClubError('already_thanked', 409);
  // The email says a note is waiting, not what it says: a note can still be reported and hidden.
  await sendEmail(db, { memberId: num(r.sender_id), template: 'thank_you_note', data: { requestId } });
  return { id: num(got[0].id) };
}

/** The notes other members left me, newest first, for my Member Card. */
export async function myThanks(db, memberId, limit = 20) {
  const rows = await db.query(
    `SELECT n.id, n.body, n.created_at, n.read_at, ${name()} AS from_name, w.title
     FROM thank_notes n JOIN members m ON m.id = n.from_id JOIN requests r ON r.id = n.request_id
       JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE n.to_id = $1 AND NOT n.hidden ORDER BY n.created_at DESC LIMIT $2`, [memberId, Math.min(Math.max(Number(limit) || 20, 1), 100)]);
  const [c] = await db.query(`SELECT count(*)::int AS all, count(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM thank_notes WHERE to_id = $1 AND NOT hidden`, [memberId]);
  return {
    total: c.all, unread: c.unread,
    notes: rows.map((n) => ({ id: num(n.id), from: n.from_name, title: n.title, body: n.body, on: day(n.created_at), unread: !n.read_at })),
  };
}

/** Mark all my notes read (once I've seen them on my Member Card). */
export async function readThanks(db, memberId, now = new Date()) {
  await db.query(`UPDATE thank_notes SET read_at = $2 WHERE to_id = $1 AND read_at IS NULL`, [memberId, now]);
  return { unread: 0 };
}

/** The member a note was left for can report it; the team then decides whether to hide it. */
export async function reportThanks(db, memberId, noteId, now = new Date()) {
  const r = await db.query(`UPDATE thank_notes SET reported_at = coalesce(reported_at, $3) WHERE id = $1 AND to_id = $2 AND NOT hidden RETURNING id`, [noteId, memberId, now]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { reported: true };
}

/** Staff: reported notes waiting for a look. */
export async function thanksQueue(db) {
  const rows = await db.query(
    `SELECT n.id, n.body, n.reported_at, ${name('f')} AS from_name, ${name('t')} AS to_name
     FROM thank_notes n JOIN members f ON f.id = n.from_id JOIN members t ON t.id = n.to_id
     WHERE n.reported_at IS NOT NULL AND NOT n.hidden ORDER BY n.reported_at LIMIT 50`);
  return rows.map((n) => ({ id: num(n.id), body: n.body, from: n.from_name, to: n.to_name, reportedOn: day(n.reported_at) }));
}

/** Staff hide a note, or keep it and clear the report. Logged with a reason. */
export async function decideThanks(db, staffId, noteId, hide, note) {
  const n = String(note || '').trim();
  if (n.length < 3) throw new ClubError('note_needed');
  return db.tx(async (t) => {
    const r = one(await t.query(
      `UPDATE thank_notes SET hidden = $2, reported_at = CASE WHEN $2 THEN reported_at ELSE NULL END WHERE id = $1 RETURNING from_id`, [noteId, !!hide]));
    if (!r) throw new ClubError('not_found', 404);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`,
      [staffId, hide ? 'hide_thank_note' : 'keep_thank_note', num(r.from_id), `thank note ${noteId}`, n]);
    return { hidden: !!hide };
  });
}

// ---------- The Wish Granted moment ----------

/**
 * Everything the Wish Granted page shows a member about one of their requests: the book, how long
 * they wished for it, who is sending it and from which state, which home it will be, and where the
 * copy has been. Only the member who asked for the book sees it.
 */
export async function grantedInfo(db, memberId, requestId, now = new Date()) {
  const r = one(await db.query(
    `SELECT r.id, r.status, r.requester_id, r.wished_since, r.requested_at, r.mailed_at, r.closed_at, r.copy_id,
            pc.hops, pc.home_state, pc.isbn, w.title, w.author, ${name('s')} AS sender,
            EXISTS (SELECT 1 FROM thank_notes n WHERE n.request_id = r.id) AS thanked
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
       JOIN members s ON s.id = r.sender_id
     WHERE r.id = $1`, [requestId]));
  if (!r || num(r.requester_id) !== memberId) throw new ClubError('not_found', 404);
  const travel = (await copyTravel(db, [num(r.copy_id)]))[num(r.copy_id)] || { homes: 1, states: [] };
  const arrived = ['received', 'received_with_problem'].includes(r.status);
  const waitedDays = r.wished_since ? Math.max(0, Math.round((new Date(r.requested_at) - new Date(r.wished_since)) / 864e5)) : null;
  return {
    requestId: num(r.id), status: r.status, arrived,
    title: r.title, author: r.author, isbn: r.isbn,
    wished: !!r.wished_since, wishedSince: day(r.wished_since), waitedDays,
    from: r.sender, fromState: r.home_state ? String(r.home_state).trim() : null,
    // This copy has been to hops+1 homes; the member who asked for it will be the next one.
    yourHome: r.hops + 2,
    states: travel.states,
    mailedOn: day(r.mailed_at), arrivedOn: arrived ? day(r.closed_at) : null,
    thanked: r.thanked,
    canThank: arrived && !r.thanked && (!r.closed_at || now - new Date(r.closed_at) <= THANKS.days * 864e5),
  };
}

// ---------- Club Stories ----------

/** A member sends in a story about the club. One waiting at a time; the team chooses which to show. */
export async function submitStory(db, memberId, body = {}, now = new Date()) {
  const text = cleanText(body.body, STORIES.max);
  const by = cleanText(body.attribution, 80);
  if (text.length < STORIES.min) throw new ClubError('story_length');
  if (by.length < 2) throw new ClubError('attribution_needed');
  const waiting = one(await db.query(`SELECT 1 FROM club_stories WHERE member_id = $1 AND status = 'waiting'`, [memberId]));
  if (waiting) throw new ClubError('story_waiting', 409);
  const r = one(await db.query(
    `INSERT INTO club_stories (member_id, attribution, body, submitted_at) VALUES ($1, $2, $3, $4) RETURNING id`, [memberId, by, text, now]));
  return { id: num(r.id), status: 'waiting' };
}

/** The stories the team chose to show, newest choice first. */
export async function clubStories(db, limit = STORIES.onHome) {
  const rows = await db.query(
    `SELECT id, attribution, body, decided_at FROM club_stories WHERE status = 'shown' ORDER BY decided_at DESC, id DESC LIMIT $1`,
    [Math.min(Math.max(Number(limit) || STORIES.onHome, 1), 50)]);
  return rows.map((s) => ({ id: num(s.id), by: s.attribution, body: s.body }));
}

/** Staff: stories waiting for a decision. */
export async function storyQueue(db) {
  const rows = await db.query(
    `SELECT s.id, s.attribution, s.body, s.submitted_at, ${name()} AS member FROM club_stories s LEFT JOIN members m ON m.id = s.member_id
     WHERE s.status = 'waiting' ORDER BY s.submitted_at LIMIT 50`);
  return rows.map((s) => ({ id: num(s.id), by: s.attribution, body: s.body, member: s.member, sentOn: day(s.submitted_at) }));
}

/** Staff show a story on Home, or not (also takes a shown story down). Logged. */
export async function decideStory(db, staffId, storyId, status, note, now = new Date()) {
  if (!['shown', 'not_shown'].includes(status)) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const r = one(await t.query(
      `UPDATE club_stories SET status = $2, decided_by = $3, decided_at = $4 WHERE id = $1 RETURNING member_id`, [storyId, status, staffId, now]));
    if (!r) throw new ClubError('not_found', 404);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`,
      [staffId, status === 'shown' ? 'show_story' : 'hide_story', num(r.member_id) || null, `story ${storyId}`, String(note || '').trim() || (status === 'shown' ? 'Shown on Home' : 'Not shown')]);
    return { status };
  });
}

// ---------- Meet the Staff ----------

const profileOut = (p) => ({
  id: num(p.id), name: p.name, role: p.role, kind: p.kind, blurb: p.blurb, favorite: p.favorite || null, since: p.since_year || null,
  sort: p.sort, shown: p.shown,
});

/** The staff and Tour Guide profiles shown on the Help page. */
export async function staffProfiles(db, all = false) {
  const rows = await db.query(`SELECT * FROM staff_profiles ${all ? '' : 'WHERE shown'} ORDER BY kind, sort, name`);
  return rows.map(profileOut);
}

/** Staff add or change a profile (with id: change). Logged. */
export async function saveStaffProfile(db, staffId, body = {}) {
  const p = {
    name: cleanText(body.name, 60), role: cleanText(body.role, 60),
    kind: body.kind === 'tour_guide' ? 'tour_guide' : 'staff',
    blurb: cleanText(body.blurb, STAFF_PROFILE.blurbMax), favorite: cleanText(body.favorite, 120) || null,
    since: body.since ? Number(body.since) : null, sort: Number.isInteger(Number(body.sort)) ? Number(body.sort) : 100,
    shown: body.shown !== false,
  };
  if (p.name.length < 2 || p.role.length < 2) throw new ClubError('profile_incomplete');
  if (p.blurb.length < STAFF_PROFILE.blurbMin) throw new ClubError('profile_incomplete');
  if (p.since != null && !(Number.isInteger(p.since) && p.since >= 1990 && p.since <= 2100)) throw new ClubError('bad_year');
  return db.tx(async (t) => {
    const vals = [p.name, p.role, p.kind, p.blurb, p.favorite, p.since, p.sort, p.shown];
    const row = body.id
      ? one(await t.query(`UPDATE staff_profiles SET name = $2, role = $3, kind = $4, blurb = $5, favorite = $6, since_year = $7, sort = $8, shown = $9, updated_at = now()
                           WHERE id = $1 RETURNING *`, [Number(body.id), ...vals]))
      : one(await t.query(`INSERT INTO staff_profiles (name, role, kind, blurb, favorite, since_year, sort, shown) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`, vals));
    if (!row) throw new ClubError('not_found', 404);
    await t.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, 'staff_profile', $2, $3)`,
      [staffId, `profile ${row.id}`, `${body.id ? 'Changed' : 'Added'} ${p.name}${p.shown ? '' : ' (hidden)'}`]);
    return profileOut(row);
  });
}

// ---------- Your Year in Books ----------

/** A member's year at the club: books that arrived, books they passed on, states, favorite shelves. */
export async function yearInBooks(db, memberId, year, now = new Date()) {
  const thisYear = now.getUTCFullYear();
  const y = Number(year) || thisYear;
  if (!Number.isInteger(y) || y < 2004 || y > thisYear) throw new ClubError('bad_year');
  const from = `${y}-01-01`, to = `${y + 1}-01-01`;
  const got = await db.query(
    `SELECT w.title, w.author, w.genre, pc.home_state, r.wished_since, r.requested_at, r.closed_at
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.requester_id = $1 AND r.status IN ${RECEIVED} AND r.closed_at >= $2 AND r.closed_at < $3 ORDER BY r.closed_at`, [memberId, from, to]);
  const sent = await db.query(
    `SELECT a.state FROM requests r LEFT JOIN member_addresses a ON a.member_id = r.requester_id
     WHERE r.sender_id = $1 AND r.status IN ${RECEIVED} AND r.closed_at >= $2 AND r.closed_at < $3`, [memberId, from, to]);
  const [c] = await db.query(
    `SELECT (SELECT count(*)::int FROM posted_copies WHERE member_id = $1 AND posted_at >= $2 AND posted_at < $3) AS posted,
            (SELECT count(*)::int FROM reviews WHERE member_id = $1 AND NOT hidden AND created_at >= $2 AND created_at < $3) AS reviews,
            (SELECT count(*)::int FROM forum_posts WHERE member_id = $1 AND NOT hidden AND created_at >= $2 AND created_at < $3) AS posts,
            (SELECT count(*)::int FROM thank_notes WHERE to_id = $1 AND NOT hidden AND created_at >= $2 AND created_at < $3) AS thanks,
            (SELECT joined_on FROM members WHERE id = $1) AS joined`, [memberId, from, to]);
  const genres = {};
  for (const b of got) if (b.genre) genres[b.genre] = (genres[b.genre] || 0) + 1;
  let longest = null;
  for (const b of got) {
    if (!b.wished_since) continue;
    const days = Math.round((new Date(b.requested_at) - new Date(b.wished_since)) / 864e5);
    if (!longest || days > longest.days) longest = { title: b.title, author: b.author, days };
  }
  return {
    year: y, years: Array.from({ length: thisYear - Math.max(2004, c.joined ? new Date(c.joined).getUTCFullYear() : thisYear) + 1 }, (_, i) => thisYear - i),
    received: got.length,
    books: got.slice(-60).map((b) => ({ title: b.title, author: b.author })),
    mailed: sent.length,
    statesFrom: uniqueInOrder(got.map((b) => b.home_state && String(b.home_state).trim()).filter(Boolean)),
    statesTo: uniqueInOrder(sent.map((s) => s.state && String(s.state).trim()).filter(Boolean)),
    genres: Object.entries(genres).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([g, n]) => ({ genre: g, books: n })),
    longestWish: longest,
    posted: c.posted, reviews: c.reviews, posts: c.posts, thanks: c.thanks,
  };
}

/**
 * The club map (Liese, Dec 16): every state a member's books have gone to, and every state books
 * came to them from, with how many books. States only, never an address. All time.
 */
export async function clubMap(db, memberId) {
  const sent = await db.query(
    `SELECT trim(r.ship_state) AS st, w.title, pc.isbn, r.closed_at FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
       JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.sender_id = $1 AND r.status IN ${RECEIVED} AND r.ship_state IS NOT NULL ORDER BY r.closed_at DESC LIMIT 2000`, [memberId]);
  const got = await db.query(
    `SELECT trim(pc.home_state) AS st, w.title, pc.isbn, r.closed_at FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
       JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.requester_id = $1 AND r.status IN ${RECEIVED} AND pc.home_state IS NOT NULL ORDER BY r.closed_at DESC LIMIT 2000`, [memberId]);
  const home = one(await db.query(`SELECT trim(state) AS st FROM member_addresses WHERE member_id = $1`, [memberId]))?.st || null;
  // By state, most books first; up to 20 newest books each (title and ISBN only, never who).
  const group = (rows) => {
    const by = new Map();
    for (const r of rows) {
      const st = String(r.st).toUpperCase();
      if (!by.has(st)) by.set(st, { state: st, books: 0, list: [] });
      const g = by.get(st);
      g.books++;
      if (g.list.length < 20) g.list.push({ title: r.title, isbn: r.isbn });
    }
    return [...by.values()].sort((a, b) => b.books - a.books || a.state.localeCompare(b.state));
  };
  const fifty = (list) => list.filter((x) => FIFTY.includes(x.state)).length;
  const s = group(sent), g = group(got);
  return { home: home ? home.toUpperCase() : null, sent: s, received: g, sentStates: fifty(s), receivedStates: fifty(g), of: FIFTY.length };
}
