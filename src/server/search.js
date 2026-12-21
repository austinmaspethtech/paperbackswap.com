// Book search for Find Books. Forgiving on purpose: members type part of a title, an author's last
// name, words in any order, "mocking bird" for "Mockingbird", or a small typo. An ISBN goes straight
// to that book. Uses the trigram indexes from migration 005.
import { num } from './db.js';
import { toIsbn13 } from './metadata.js';

export function normalize(q) {
  const text = String(q || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 120);
  const words = text.split(' ').filter((w) => w.length > 1 || /\d/.test(w)).slice(0, 8);
  return { text, words, squashed: text.replace(/ /g, '') };
}

const likeEsc = (s) => s.replace(/[%_\\]/g, '\\$&');

/**
 * search(db, q, { available, limit }) -> [{ workId, isbn, title, author, genre, format, copies }]
 * A book matches when every typed word appears in its title or author (partial words count),
 * or the whole query matches with the spaces taken out, or it is a close spelling.
 */
/**
 * Extra filters for Find and Advanced Search (staff to-do #12, #13). `notGenre` leaves out one genre;
 * `publisher` matches the saved publisher of any edition, as `exact`, `includes` (default) or `begins`.
 * `add(value)` pushes a query parameter and returns its $n; `genreCol` and `idCol` name the work's genre and id in the caller's query.
 */
export function extraFilters({ notGenre = null, publisher = null, pubMode = 'includes' } = {}, add, genreCol, idCol) {
  const out = [];
  if (notGenre) out.push(`${genreCol} IS DISTINCT FROM ${add(String(notGenre).slice(0, 60))}`);
  const pub = String(publisher || '').trim().toLowerCase().slice(0, 80);
  if (pub) {
    const esc = likeEsc(pub);
    const test = pubMode === 'exact' ? `lower(m.publisher) = ${add(pub)}` : pubMode === 'begins' ? `lower(m.publisher) LIKE ${add(`${esc}%`)}` : `lower(m.publisher) LIKE ${add(`%${esc}%`)}`;
    out.push(`EXISTS (SELECT 1 FROM editions pe JOIN book_metadata m ON m.isbn = pe.isbn WHERE pe.work_id = ${idCol} AND ${test})`);
  }
  return out;
}

export async function searchBooks(db, q, { available = false, limit = 24, format = null, notGenre = null, publisher = null, pubMode = 'includes' } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 24, 1), 50);
  const isbn = toIsbn13(String(q || '').replace(/[\s-]/g, ''));
  const avail = available ? 'AND copies > 0' : '';
  const base = `
    SELECT w.id, w.title, w.author, w.genre,
           (SELECT min(e.isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
           (SELECT min(e.format::text) FROM editions e WHERE e.work_id = w.id) AS format,
           (SELECT count(*)::int FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
             WHERE e.work_id = w.id AND pc.removed_at IS NULL
               AND EXISTS (SELECT 1 FROM members s WHERE s.id = pc.member_id AND s.status = 'active' AND NOT s.vacation_hold AND NOT s.shelf_hold)
               AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))) AS copies`;
  let rows;
  if (isbn) {
    rows = await db.query(`SELECT * FROM (${base}, 1.0 AS score FROM works w WHERE w.id IN (SELECT work_id FROM editions WHERE isbn = $1)) x WHERE true ${avail} LIMIT 1`, [isbn]);
  } else {
    const { text, words, squashed } = normalize(q);
    if (squashed.length < 2) return [];
    const params = [text, `%${likeEsc(squashed)}%`];
    const each = words.map((w) => { params.push(`%${likeEsc(w)}%`); return `w.search_text LIKE $${params.length}`; });
    const allWords = each.length ? `(${each.join(' AND ')})` : 'false';
    const extra = extraFilters({ notGenre, publisher, pubMode }, (v) => { params.push(v); return `$${params.length}`; }, 'x.genre', 'x.id');
    params.push(lim);
    // Settings for this search only (a transaction, so they never leak to other queries on a pooled
    // connection): typo tolerance looser than the default 0.6 ("tolkein" finds "Tolkien"), and use the
    // trigram indexes even when the planner guesses a full scan is cheaper (it isn't at catalog size;
    // see scripts/scale-test.mjs).
    // Two steps so it stays fast at catalog size: rank matching works on the trigram indexes alone,
    // then count copies only for the best few hundred.
    const run = (where) => db.tx(async (t) => {
      await t.query(`SELECT set_config('pg_trgm.word_similarity_threshold', '0.3', true), set_config('enable_seqscan', 'off', true)`);
      return t.query(
      `WITH cand AS (
         SELECT w.id,
           (CASE WHEN lower(w.title) = $1 THEN 3 WHEN lower(w.title) LIKE $1 || '%' THEN 2 ELSE 0 END)
           + word_similarity($1, w.search_text) AS score,
           (${allWords} OR w.search_squashed LIKE $2) AS strong
         FROM works w
         WHERE ${where}
         ORDER BY score DESC, w.id
         LIMIT ${available ? 600 : 200}
       )
       SELECT * FROM (
         ${base}, cand.score, cand.strong FROM cand JOIN works w ON w.id = cand.id
       ) x WHERE true ${avail} ${extra.map((e) => `AND ${e}`).join(' ')}
       ORDER BY score DESC, copies DESC, title
       LIMIT $${params.length}`, params);
    });
    // Books that match every word (or the squashed title) come first; only when there are none do we
    // look for near-misses. Same results as one query, but a common word never scores the whole catalog twice.
    rows = await run(`${allWords} OR w.search_squashed LIKE $2`);
    if (!rows.length) rows = await run(`length($1) >= 4 AND $1 <% w.search_text`);
  }
  // When some books match every word, leave out the ones that only look alike; with typos only,
  // keep the close ones ("hobit" finds The Hobbit, not Homesteading).
  if (rows.some((r) => r.strong)) rows = rows.filter((r) => r.strong || r.score >= 1);
  else if (rows.length) { const top = Number(rows[0].score); rows = rows.filter((r) => Number(r.score) >= Math.max(0.45, top * 0.8)); }
  if (format) rows = rows.filter((r) => r.format === format);
  return rows.map((r) => ({ workId: num(r.id), isbn: r.isbn, title: r.title, author: r.author, genre: r.genre, format: r.format, copies: r.copies }));
}
