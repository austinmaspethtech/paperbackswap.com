// Launch list C20: fill in covers and descriptions for the whole catalog, a little at a time.
// Runs from the 15-minute cron. Books members can see first (copies on shelves, then wishes), then
// the rest. Polite to Open Library and Google Books: a small batch, one at a time, and a source that
// is down or over its limit just means "try again next run" (lookupBook doesn't cache those misses).
import { lookupBook } from './metadata.js';

export const DEFAULT_PER_RUN = 60; // about 5,700 a day; book pages also look up on first visit

export async function backfillBatch(db, { fetch: f = fetch, env = {}, now = new Date(), limit } = {}) {
  const n = Math.max(0, Math.min(Number(limit ?? env.BACKFILL_PER_RUN ?? DEFAULT_PER_RUN) || 0, 500));
  if (!n) return { looked: 0, found: 0, unavailable: 0, left: null };
  const rows = await db.query(`
    SELECT e.isbn FROM editions e
    WHERE NOT EXISTS (SELECT 1 FROM book_metadata b WHERE b.isbn = e.isbn)
    ORDER BY (EXISTS (SELECT 1 FROM posted_copies pc WHERE pc.isbn = e.isbn AND pc.removed_at IS NULL)) DESC,
             (EXISTS (SELECT 1 FROM wishes w WHERE w.work_id = e.work_id)) DESC,
             e.work_id
    LIMIT $1`, [n]);
  const out = { looked: 0, found: 0, unavailable: 0 };
  for (const r of rows) {
    const b = await lookupBook(db, r.isbn, { fetch: f, env, now });
    out.looked++;
    if (b.found) out.found++;
    if (b.error === 'sources_unavailable') { out.unavailable++; if (out.unavailable >= 3) break; } // sources struggling: stop for now
  }
  const [left] = await db.query(`SELECT count(*)::int AS n FROM editions e WHERE NOT EXISTS (SELECT 1 FROM book_metadata b WHERE b.isbn = e.isbn)`);
  return { ...out, left: left.n };
}

// ---------- Covers kept in our own storage (Cloudflare R2), so the club doesn't depend on Open Library ----------

const SIZES = new Set(['S', 'M', 'L']);

/**
 * GET /covers/{isbn}-{S|M|L}.jpg. From R2 when we have it; otherwise fetched once from Open Library
 * and saved to R2 (when the COVERS bucket is bound). Without R2 it sends the browser to Open Library.
 */
export async function serveCover(pathname, { env = {}, fetch: f = fetch, ctx = null } = {}) {
  const m = pathname.match(/^\/covers\/(\d{13})-([SML])\.jpg$/);
  if (!m || !SIZES.has(m[2])) return new Response('Not found', { status: 404 });
  const [, isbn, size] = m;
  const key = `covers/${isbn}-${size}.jpg`;
  const source = `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`;
  const headers = { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=2592000, immutable' };
  // Without R2, send the browser to Open Library, and let it remember that for a day (C37).
  if (!env.COVERS) return new Response(null, { status: 302, headers: { location: source, 'cache-control': 'public, max-age=86400' } });
  const hit = await env.COVERS.get(key);
  if (hit) return new Response(hit.body, { headers });
  const miss = await env.COVERS.get(`covers-none/${isbn}-${size}`);
  if (miss) return new Response('No cover', { status: 404, headers: { 'cache-control': 'public, max-age=86400' } });
  const r = await f(source, { redirect: 'follow' });
  if (!r.ok) {
    // Remember "no cover" for a while so we don't ask Open Library again on every page view.
    if (r.status === 404) {
      const mark = env.COVERS.put(`covers-none/${isbn}-${size}`, '', { customMetadata: { at: new Date().toISOString() } });
      if (ctx?.waitUntil) ctx.waitUntil(mark); else await mark;
    }
    return new Response('No cover', { status: 404, headers: { 'cache-control': 'public, max-age=3600' } });
  }
  const bytes = await r.arrayBuffer();
  const save = env.COVERS.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  if (ctx?.waitUntil) ctx.waitUntil(save); else await save;
  return new Response(bytes, { headers });
}
