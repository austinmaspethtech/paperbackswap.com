// Launch list C23: linked editions, which editions a wish will take (and an email when another
// edition is posted), series ("Book 2 in the series"), Order This Copy, and Most Traveled Copies.
import { ClubError, num, one } from './db.js';
import { SENDER_OK } from './club.js';
import { sendEmail } from './email.js';
export { parseSeries } from '../lib/series.js';

export const FORMATS = ['paperback', 'hardcover', 'audio_cd', 'other'];
export const FORMAT_NAME = { paperback: 'paperback', hardcover: 'hardcover', audio_cd: 'audio book', other: 'other edition' };
const FREE = `pc.removed_at IS NULL AND ${SENDER_OK}
  AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))
  AND NOT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = pc.id AND o.status = 'open')`;

async function workOf(db, isbn) {
  return one(await db.query(`SELECT w.id, w.title, w.author, w.series, w.series_no FROM editions e JOIN works w ON w.id = e.work_id WHERE e.isbn = $1`, [isbn]));
}

/**
 * Everything the book page adds for C23. Fills a work's series from the book sources the first
 * time it's known (staff can correct it on the Staff Desk).
 */
export async function bookExtras(db, isbn, memberId = null) {
  const w = await workOf(db, isbn);
  if (!w) return { known: false };
  const workId = num(w.id);
  if (!w.series) {
    const meta = one(await db.query(
      `SELECT bm.series, bm.series_no FROM book_metadata bm JOIN editions e ON e.isbn = bm.isbn
       WHERE e.work_id = $1 AND bm.series IS NOT NULL ORDER BY (bm.isbn = $2) DESC LIMIT 1`, [workId, isbn]));
    if (meta) {
      await db.query(`UPDATE works SET series = $2, series_no = $3 WHERE id = $1 AND series IS NULL`, [workId, meta.series, meta.series_no]);
      w.series = meta.series; w.series_no = meta.series_no;
    }
  }
  const editions = await db.query(
    `SELECT e.isbn, e.format, e.large_print,
            (SELECT count(*)::int FROM posted_copies pc WHERE pc.isbn = e.isbn AND pc.member_id IS DISTINCT FROM $2 AND ${FREE}) AS free
     FROM editions e WHERE e.work_id = $1 ORDER BY (e.isbn = $3) DESC, e.format, e.isbn LIMIT 30`, [workId, memberId, isbn]);
  const copies = await db.query(
    `SELECT pc.id, pc.isbn, pc.hops, pc.condition_note, e.format, e.large_print,
            coalesce(m.nickname, m.first_name || ' ' || left(m.last_name, 1) || '.') AS name, m.joined_on, m.home_smoke_free, m.home_pet_free
     FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN members m ON m.id = pc.member_id
     WHERE e.work_id = $1 AND pc.member_id IS DISTINCT FROM $2 AND ${FREE}
     ORDER BY pc.posted_at, pc.id LIMIT 20`, [workId, memberId]);
  let series = null;
  if (w.series) {
    const books = await db.query(
      `SELECT w.id, w.title, w.series_no, (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
              EXISTS (SELECT 1 FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE e.work_id = w.id AND ${FREE}) AS on_shelf,
              ($2::bigint IS NOT NULL AND EXISTS (SELECT 1 FROM wishes x WHERE x.work_id = w.id AND x.member_id = $2)) AS wished
       FROM works w WHERE lower(w.series) = lower($1) ORDER BY w.series_no NULLS LAST, w.title LIMIT 60`, [w.series, memberId]);
    const list = books.map((b) => ({ workId: num(b.id), title: b.title, no: b.series_no, isbn: b.isbn, onShelf: b.on_shelf, wished: b.wished, isThis: num(b.id) === workId }));
    const next = w.series_no != null ? list.find((b) => b.no === w.series_no + 1) || null : null;
    series = { name: w.series, no: w.series_no, books: list, next };
  }
  const wish = memberId ? one(await db.query(`SELECT id, formats FROM wishes WHERE member_id = $1 AND work_id = $2`, [memberId, workId])) : null;
  return {
    known: true, workId,
    editions: editions.map((e) => ({ isbn: e.isbn, format: e.format, largePrint: e.large_print, free: e.free, isThis: e.isbn === isbn })),
    copies: copies.map((c) => ({
      id: num(c.id), isbn: c.isbn, format: c.format, largePrint: c.large_print, note: c.condition_note, homes: c.hops + 1, name: c.name,
      since: c.joined_on ? new Date(c.joined_on).getUTCFullYear() : null,
      home: [c.home_smoke_free === true && 'smoke-free home', c.home_smoke_free === false && 'smoker in the home', c.home_pet_free === true && 'pet-free home', c.home_pet_free === false && 'pets in the home'].filter(Boolean),
    })),
    series,
    wishFormats: wish ? (parseArr(wish.formats)) : undefined,
  };
}

// PGlite and node-postgres hand back enum arrays as either arrays or '{a,b}' strings.
function parseArr(v) {
  if (v == null) return null;
  if (Array.isArray(v)) return v;
  return String(v).replace(/^\{|\}$/g, '').split(',').filter(Boolean);
}

/** Which editions a wish will take: null (any edition) or a list of formats. */
export async function setWishFormats(db, memberId, workId, formats) {
  let list = null;
  if (Array.isArray(formats)) {
    list = [...new Set(formats.map(String))];
    if (!list.length || list.some((f) => !FORMATS.includes(f))) throw new ClubError('bad_request');
    if (list.length === FORMATS.length) list = null;
  } else if (formats != null) throw new ClubError('bad_request');
  const r = await db.query(`UPDATE wishes SET formats = $3::book_format[] WHERE member_id = $1 AND work_id = $2 RETURNING id`, [memberId, workId, list ? `{${list.join(',')}}` : null]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { formats: list };
}

/**
 * A member posts a book: if they received this ISBN through the club and haven't posted that
 * copy again yet, the new shelf copy continues its journey.
 */
export async function linkJourney(db, memberId, isbn, copyId) {
  const parent = one(await db.query(
    `SELECT pc.id, pc.hops FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
     WHERE r.requester_id = $1 AND pc.isbn = $2 AND r.status IN ('received', 'received_with_problem')
       AND NOT EXISTS (SELECT 1 FROM posted_copies c WHERE c.came_from = pc.id)
     ORDER BY r.closed_at DESC NULLS LAST, r.id DESC LIMIT 1`, [memberId, isbn]));
  if (!parent) return 0;
  try {
    await db.query(`UPDATE posted_copies SET came_from = $2, hops = $3 WHERE id = $1 AND came_from IS NULL`, [copyId, parent.id, parent.hops + 1]);
  } catch { return 0; } // two posts at once: the other one continued the journey
  return parent.hops + 1;
}

/** The copies that have been to the most homes, for the Top 100s. First names only. */
export async function mostTraveled(db, limit = 25) {
  const rows = await db.query(
    `SELECT pc.id, pc.hops, pc.isbn, pc.removed_at IS NULL AS on_shelf, w.title, w.author,
            coalesce(m.nickname, m.first_name) AS now_with
     FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id JOIN members m ON m.id = pc.member_id
     WHERE pc.hops > 0 AND NOT EXISTS (SELECT 1 FROM posted_copies c WHERE c.came_from = pc.id)
     ORDER BY pc.hops DESC, pc.posted_at LIMIT $1`, [Math.min(Math.max(Number(limit) || 25, 1), 100)]);
  return rows.map((r) => ({ copyId: num(r.id), homes: r.hops + 1, isbn: r.isbn, title: r.title, author: r.author, nowWith: r.now_with, onShelf: r.on_shelf }));
}

/** A copy's journey, oldest home first (first names only, no places). */
export async function journey(db, copyId) {
  const rows = await db.query(
    `WITH RECURSIVE j AS (
       SELECT id, came_from, member_id, posted_at, 0 AS d FROM posted_copies WHERE id = $1
       UNION ALL SELECT p.id, p.came_from, p.member_id, p.posted_at, j.d + 1 FROM posted_copies p JOIN j ON p.id = j.came_from WHERE j.d < 200)
     SELECT coalesce(m.nickname, m.first_name) AS name, j.posted_at FROM j JOIN members m ON m.id = j.member_id ORDER BY j.d DESC`, [copyId]);
  if (!rows.length) throw new ClubError('not_found', 404);
  return rows.map((r) => ({ name: r.name, postedOn: new Date(r.posted_at).toISOString().slice(0, 10) }));
}

/**
 * Nobody in line takes this copy's edition: tell members whose wish is limited to other editions
 * that this one is on a shelf, in case they'd take it. Once per wish and copy, first 10 in line.
 */
export async function editionAlerts(db, copyId) {
  const copy = one(await db.query(
    `SELECT pc.id, pc.member_id, e.work_id, e.format, w.title, w.author, pc.isbn FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE pc.id = $1 AND ${FREE}`, [copyId]));
  if (!copy) return 0;
  const wishes = await db.query(
    `SELECT x.id, x.member_id, x.formats FROM wishes x JOIN members m ON m.id = x.member_id
     WHERE x.work_id = $1 AND x.member_id <> $2 AND NOT x.on_hold AND m.status = 'active'
       AND x.formats IS NOT NULL AND NOT ($3::book_format = ANY (x.formats))
       AND NOT EXISTS (SELECT 1 FROM edition_alerts a WHERE a.wish_id = x.id AND a.copy_id = $4)
     ORDER BY x.added_at, x.id LIMIT 10`, [copy.work_id, copy.member_id, copy.format, copyId]);
  for (const x of wishes) {
    await db.query(`INSERT INTO edition_alerts (wish_id, copy_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [x.id, copyId]);
    await sendEmail(db, { memberId: num(x.member_id), template: 'edition_posted', data: {
      title: copy.title, author: copy.author, isbn: copy.isbn, format: FORMAT_NAME[copy.format] || 'edition',
      wanted: parseArr(x.formats).map((f) => FORMAT_NAME[f] || f),
    } });
  }
  return wishes.length;
}
