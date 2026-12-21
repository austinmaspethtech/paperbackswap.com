// Launch list C22: browse the catalog without typing (by genre, Just Posted, most wished, A to Z),
// and saved searches that email a member when a matching book is posted.
import { ClubError, num, one } from './db.js';
import { searchBooks, extraFilters } from './search.js';
import { sendEmail } from './email.js';

const FORMATS = ['paperback', 'hardcover', 'audio_cd', 'other'];
const PER_PAGE = 24;
const COPIES_OK = `pc.removed_at IS NULL
  AND EXISTS (SELECT 1 FROM members s WHERE s.id = pc.member_id AND s.status = 'active' AND NOT s.vacation_hold AND NOT s.shelf_hold)
  AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))`;

export async function genres(db) {
  const rows = await db.query(`SELECT genre, count(*)::int AS n FROM works WHERE genre IS NOT NULL AND genre <> '' GROUP BY genre ORDER BY genre`);
  return rows.map((r) => ({ genre: r.genre, books: r.n }));
}

/** Browse with no search words. sort: 'new' (Just Posted), 'wished' (most wished), 'longwait' (Grant a Special Wish: longest-waiting wishes nobody can fill yet), 'title' (Title A to Z), 'author' (Author A to Z, by last name). */
export async function browseBooks(db, { genre = null, format = null, available = false, sort = 'new', page = 1, notGenre = null, publisher = null, pubMode = 'includes' } = {}) {
  const p = Math.max(1, Math.min(Number(page) || 1, 200));
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [];
  if (genre) where.push(`w.genre = ${add(String(genre).slice(0, 60))}`);
  if (format && FORMATS.includes(format)) where.push(`EXISTS (SELECT 1 FROM editions f WHERE f.work_id = w.id AND f.format = ${add(format)}::book_format)`);
  where.push(...extraFilters({ notGenre, publisher, pubMode }, add, 'w.genre', 'w.id'));
  const copies = `(SELECT count(*)::int FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE e.work_id = w.id AND ${COPIES_OK})`;
  let from, order;
  if (sort === 'new') {
    // Just Posted: books with a copy posted in the last 60 days, newest first.
    from = `(SELECT e.work_id, max(pc.posted_at) AS last_posted FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
             WHERE ${COPIES_OK} AND pc.posted_at > now() - interval '60 days' GROUP BY e.work_id) j JOIN works w ON w.id = j.work_id`;
    order = 'j.last_posted DESC, w.id DESC';
  } else if (sort === 'longwait') {
    // Grant a Special Wish: books members have waited longest for, with no copy anyone can send yet.
    from = `(SELECT work_id, min(added_at) AS since, count(*)::int AS wishers FROM wishes GROUP BY work_id) j JOIN works w ON w.id = j.work_id`;
    order = 'j.since, w.title, w.id';
    where.push(`${copies} = 0`);
  } else if (sort === 'wished') {
    from = `(SELECT work_id, count(*)::int AS wishers FROM wishes GROUP BY work_id) j JOIN works w ON w.id = j.work_id`;
    order = 'j.wishers DESC, w.title';
  } else {
    from = 'works w';
    // Author A to Z goes by last name ("Harper Lee" under L), then title.
    order = sort === 'author' ? `lower(regexp_replace(trim(w.author), '^.*\\s', '')), lower(w.author), w.title, w.id` : 'w.title, w.id';
  }
  if (available) where.push(`${copies} > 0`);
  const rows = await db.query(
    `SELECT w.id, w.title, w.author, w.genre, (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
            (SELECT min(format::text) FROM editions e WHERE e.work_id = w.id) AS format, ${copies} AS copies${sort === 'longwait' ? ', j.since, j.wishers' : ''}
     FROM ${from} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY ${order} LIMIT ${PER_PAGE + 1} OFFSET ${(p - 1) * PER_PAGE}`, params);
  return {
    page: p, more: rows.length > PER_PAGE,
    books: rows.slice(0, PER_PAGE).map((r) => ({ workId: num(r.id), isbn: r.isbn, title: r.title, author: r.author, genre: r.genre, format: r.format, copies: r.copies,
      ...(sort === 'longwait' ? { waitingSince: new Date(r.since).toISOString().slice(0, 10), wishers: r.wishers } : {}) })),
  };
}

// ---------- Saved searches ----------

const clean = (q) => ({
  q: String(q.q || '').trim().slice(0, 120) || null,
  genre: q.genre ? String(q.genre).slice(0, 60) : null,
  format: FORMATS.includes(q.format) ? q.format : null,
});
export const describeSearch = (q) => [q.q && `“${q.q}”`, q.genre, q.format && { paperback: 'paperback', hardcover: 'hardcover', audio_cd: 'audiobook on CD', other: 'other format' }[q.format]].filter(Boolean).join(', ') || 'Everything';

export async function saveSearch(db, memberId, body, now = new Date()) {
  const q = clean(body || {});
  if (!q.q && !q.genre) throw new ClubError('search_too_wide');
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM saved_searches WHERE member_id = $1`, [memberId]);
  if (n >= 25) throw new ClubError('too_many_searches');
  const row = one(await db.query(
    `INSERT INTO saved_searches (member_id, q, genre, format, notify, checked_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $6)
     ON CONFLICT (member_id, coalesce(q, ''), coalesce(genre, ''), coalesce(format, '')) DO UPDATE SET notify = EXCLUDED.notify RETURNING id`,
    [memberId, q.q, q.genre, q.format, body.notify !== false, now]));
  return { id: num(row.id), label: describeSearch(q) };
}

export async function mySearches(db, memberId) {
  const rows = await db.query(`SELECT id, q, genre, format, notify, created_at FROM saved_searches WHERE member_id = $1 ORDER BY created_at DESC, id DESC`, [memberId]);
  return rows.map((r) => ({ id: num(r.id), q: r.q, genre: r.genre, format: r.format, notify: r.notify, label: describeSearch(r) }));
}

export async function changeSearch(db, memberId, id, { notify, remove }) {
  if (remove) { await db.query(`DELETE FROM saved_searches WHERE id = $1 AND member_id = $2`, [id, memberId]); return { removed: true }; }
  const r = await db.query(`UPDATE saved_searches SET notify = $3 WHERE id = $1 AND member_id = $2 RETURNING id`, [id, memberId, !!notify]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { notify: !!notify };
}

/**
 * Daily: for each saved search with alerts on, books posted since it was last checked that match.
 * One email per member listing them (at most 10 books per search), never the member's own postings.
 */
export async function savedSearchAlerts(db, now = new Date()) {
  const searches = await db.query(`SELECT s.*, m.status FROM saved_searches s JOIN members m ON m.id = s.member_id WHERE s.notify AND m.status = 'active' ORDER BY s.member_id, s.id`);
  const byMember = new Map();
  for (const s of searches) {
    const since = s.checked_at;
    let hits;
    if (s.q) {
      const found = await searchBooks(db, s.q, { limit: 50, format: s.format });
      const ids = found.filter((b) => !s.genre || b.genre === s.genre).map((b) => b.workId);
      hits = ids.length ? await db.query(
        `SELECT DISTINCT w.id, w.title, w.author, e.isbn FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
         WHERE w.id = ANY($1::bigint[]) AND pc.posted_at > $2 AND pc.member_id <> $3 AND ${COPIES_OK} LIMIT 10`, [ids, since, s.member_id]) : [];
    } else {
      hits = await db.query(
        `SELECT DISTINCT w.id, w.title, w.author, e.isbn FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
         WHERE w.genre = $1 AND ($4::book_format IS NULL OR e.format = $4::book_format) AND pc.posted_at > $2 AND pc.member_id <> $3 AND ${COPIES_OK} LIMIT 10`,
        [s.genre, since, s.member_id, s.format]);
    }
    await db.query(`UPDATE saved_searches SET checked_at = $2 WHERE id = $1`, [s.id, now]);
    if (!hits.length) continue;
    if (!byMember.has(s.member_id)) byMember.set(s.member_id, []);
    byMember.get(s.member_id).push({ label: describeSearch(s), books: hits.map((b) => ({ title: b.title, author: b.author, isbn: b.isbn })) });
  }
  for (const [memberId, matches] of byMember) await sendEmail(db, { memberId: num(memberId), template: 'saved_search_match', data: { matches } });
  return { members: byMember.size };
}
