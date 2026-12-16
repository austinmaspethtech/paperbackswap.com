// Library-sale helper (Liese's review, Dec 16): members buy books at library sales just to fill wishes.
// Scan or type an ISBN and see whether anyone wishes for it (any edition), how many, and for how long.
// "Unique wishes" are books only one or two members want, which nobody else is looking out for.
import { num } from './db.js';
import { toIsbn13 } from './metadata.js';

export const UNIQUE_MAX = 2; // "only one or a few members"
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const AVAILABLE = `pc.removed_at IS NULL
  AND EXISTS (SELECT 1 FROM members s WHERE s.id = pc.member_id AND s.status = 'active' AND NOT s.vacation_hold AND NOT s.shelf_hold)
  AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))`;

/** Up to 50 ISBNs at once. Each: wished or not, how many wish, since when, and copies already free. */
export async function checkIsbns(db, raw = []) {
  const list = [...new Set((Array.isArray(raw) ? raw : [raw]).slice(0, 50).map((x) => toIsbn13(String(x))).filter(Boolean))];
  const out = [];
  for (const isbn of list) {
    const [r] = await db.query(
      `SELECT w.id, w.title, w.author,
              (SELECT count(*)::int FROM wishes x WHERE x.work_id = w.id) AS wishers,
              (SELECT min(added_at) FROM wishes x WHERE x.work_id = w.id) AS since,
              (SELECT count(*)::int FROM posted_copies pc JOIN editions e2 ON e2.isbn = pc.isbn WHERE e2.work_id = w.id AND ${AVAILABLE}) AS copies
         FROM editions e JOIN works w ON w.id = e.work_id WHERE e.isbn = $1`, [isbn]);
    if (!r) { out.push({ isbn, known: false, wishers: 0 }); continue; }
    const wishers = r.wishers;
    out.push({
      isbn, known: true, workId: num(r.id), title: r.title, author: r.author, wishers, waitingSince: day(r.since),
      copiesFree: r.copies, unique: wishers > 0 && wishers <= UNIQUE_MAX,
      // Worth buying for the club: someone is waiting and no posted copy can fill it yet.
      worthIt: wishers > r.copies,
    });
  }
  return out;
}

/** Books only one or two members wish for and nobody can send yet, longest wait first. */
export async function uniqueWishes(db, { page = 1 } = {}) {
  const p = Math.max(1, Math.min(Number(page) || 1, 100));
  const rows = await db.query(
    `SELECT w.id, w.title, w.author, (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn, j.wishers, j.since
       FROM (SELECT work_id, count(*)::int AS wishers, min(added_at) AS since FROM wishes GROUP BY work_id HAVING count(*) <= ${UNIQUE_MAX}) j
       JOIN works w ON w.id = j.work_id
      WHERE NOT EXISTS (SELECT 1 FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE e.work_id = w.id AND ${AVAILABLE})
      ORDER BY j.since, w.id LIMIT 51 OFFSET ${(p - 1) * 50}`);
  return {
    page: p, more: rows.length > 50,
    books: rows.slice(0, 50).map((r) => ({ workId: num(r.id), title: r.title, author: r.author, isbn: r.isbn, wishers: r.wishers, waitingSince: day(r.since) })),
  };
}
