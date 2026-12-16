// Book details by ISBN: cover, description, publisher, pages. Tries Open Library first (free, open data),
// then Google Books (free; an optional GOOGLE_BOOKS_KEY raises the daily limit), then ISBNdb once
// Austin adds ISBNDB_KEY (paid). Results are saved in book_metadata so each ISBN is looked up once.
// Member reviews are our own (table `reviews`); nothing here fetches reviews from other sites.
import { isValidIsbn } from '../lib/rules.js';
import { one } from './db.js';
import { parseSeries } from '../lib/series.js';

const UA = 'NewPaperBackSwap/0.1 (book cover lookup)';
const FOUND_DAYS = 30;
const CACHE_SINCE = new Date('2026-12-16T18:00:00Z');
const MISSING_DAYS = 7;

/** Any valid ISBN-10 or ISBN-13 as ISBN-13, or null. */
export function toIsbn13(raw) {
  const s = String(raw || '').replace(/[-\s]/g, '').toUpperCase();
  if (!isValidIsbn(s)) return null;
  if (s.length === 13) return s;
  const core = '978' + s.slice(0, 9);
  const sum = [...core].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
}

/** Plain text from a source description (Google sends some HTML). */
export function cleanText(s, max = 2000) {
  if (!s) return null;
  let t = String(typeof s === 'object' ? s.value || '' : s)
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  // Open Library descriptions often end with a "----" line and "Also contained in:" links. Keep the story only.
  t = t.split(/-{3,}|\bAlso contained in\b/i)[0]
    .replace(/^\s*(Also contained in|See also|Contains):?.*$/gim, '')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]*\)/g, '$1')   // [text](link) -> text
    .replace(/\[\d+\]:\s*\S+/g, '').replace(/\[(\d+)\]/g, '')     // reference-style links
    .replace(/https?:\/\/\S+/g, '')                                // bare links
    .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/^#+\s*/gm, '')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) return null;
  if (t.length > max) t = t.slice(0, t.lastIndexOf(' ', max)) + '…';
  return t;
}

async function getJson(fetchFn, url) {
  const res = await fetchFn(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lookup_${res.status}`);
  return res.json();
}

// Open Library lists a series on many editions, e.g. ["Outlander ; 3"].
function seriesOf(list) {
  const p = Array.isArray(list) && typeof list[0] === 'string' ? parseSeries(list[0]) : null;
  return p ? { series: p.name, series_no: p.no } : {};
}

export const SOURCES = {
  async openlibrary(isbn, { fetch: f }) {
    const s = await getJson(f, `https://openlibrary.org/search.json?isbn=${isbn}&fields=key,title,author_name,cover_i,publisher,first_publish_year,number_of_pages_median&limit=1`);
    const d = s?.docs?.[0];
    if (!d) return null;
    let description = null;
    if (d.key && /^\/works\/OL\d+W$/.test(d.key)) {
      const w = await getJson(f, `https://openlibrary.org${d.key}.json`).catch(() => null);
      description = cleanText(w?.description);
    }
    // This exact edition's publisher and pages (the search result mixes every edition, even foreign ones).
    const ed = await getJson(f, `https://openlibrary.org/isbn/${isbn}.json`).catch(() => null);
    return {
      title: d.title || null,
      authors: (d.author_name || []).join('; ') || null,
      description,
      cover_url: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
      publisher: (Array.isArray(ed?.publishers) && ed.publishers[0]) || d.publisher?.[0] || null,
      published: (typeof ed?.publish_date === 'string' && ed.publish_date.slice(0, 40)) || (d.first_publish_year ? String(d.first_publish_year) : null),
      pages: (Number.isInteger(ed?.number_of_pages) && ed.number_of_pages) || d.number_of_pages_median || null,
      ...seriesOf(ed?.series),
    };
  },
  async googlebooks(isbn, { fetch: f, env }) {
    const key = env.GOOGLE_BOOKS_KEY ? `&key=${encodeURIComponent(env.GOOGLE_BOOKS_KEY)}` : '';
    const s = await getJson(f, `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1${key}`);
    const v = s?.items?.[0]?.volumeInfo;
    if (!v) return null;
    const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail;
    return {
      title: v.subtitle ? `${v.title}: ${v.subtitle}` : v.title || null,
      authors: (v.authors || []).join('; ') || null,
      description: cleanText(v.description),
      cover_url: img ? img.replace(/^http:/, 'https:').replace('&edge=curl', '') : null,
      publisher: v.publisher || null,
      published: v.publishedDate || null,
      pages: v.pageCount || null,
    };
  },
  // Paid; switched on when Austin adds ISBNDB_KEY as a Cloudflare secret.
  async isbndb(isbn, { fetch: f, env }) {
    if (!env.ISBNDB_KEY) return null;
    const res = await f(`https://api2.isbndb.com/book/${isbn}`, { headers: { Authorization: env.ISBNDB_KEY, 'user-agent': UA }, signal: AbortSignal.timeout(6000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`lookup_${res.status}`);
    const b = (await res.json())?.book;
    if (!b) return null;
    return {
      title: b.title || null, authors: (b.authors || []).join('; ') || null, description: cleanText(b.synopsis || b.overview),
      cover_url: b.image || null, publisher: b.publisher || null, published: b.date_published || null, pages: b.pages || null,
    };
  },
};
export const ORDER = ['openlibrary', 'googlebooks', 'isbndb'];

const FIELDS = ['title', 'authors', 'publisher', 'published', 'pages', 'series', 'series_no'];

/**
 * Book details for an ISBN, from the cache or the outside sources. Never throws for a source
 * that is down or over its limit: it moves on to the next one, and doesn't cache a miss caused by errors.
 */
export async function lookupBook(db, raw, { fetch: f = fetch, env = {}, now = new Date(), sources = SOURCES, order = ORDER } = {}) {
  const isbn = toIsbn13(raw);
  if (!isbn) return { isbn: null, found: false, error: 'bad_isbn' };
  // A club number (a book with no ISBN, C24): nothing to look up outside.
  if (isbn.startsWith('29')) return shape({ isbn, found: false });
  const cached = one(await db.query(`SELECT * FROM book_metadata WHERE isbn = $1`, [isbn]));
  if (cached) {
    const age = (now - new Date(cached.fetched_at)) / 864e5;
    // Rows saved before the edition-publisher fix (Dec 16, 2026) are looked up again once.
    const fresh = new Date(cached.fetched_at) >= CACHE_SINCE || now < CACHE_SINCE;
    if (fresh && age < (cached.found ? FOUND_DAYS : MISSING_DAYS)) return shape(cached);
  }
  const out = { isbn, found: false, title: null, authors: null, description: null, description_source: null, cover_url: null, cover_source: null, publisher: null, published: null, pages: null, series: null, series_no: null };
  if (cached?.description_source === 'staff') { out.description = cached.description; out.description_source = 'staff'; }
  let errors = 0;
  for (const name of order) {
    let r = null;
    try { r = await sources[name](isbn, { fetch: f, env }); } catch { errors++; continue; }
    if (!r) continue;
    out.found = true;
    for (const k of FIELDS) if (out[k] == null && r[k] != null) out[k] = r[k];
    if (!out.description && r.description) { out.description = r.description; out.description_source = name; }
    if (!out.cover_url && r.cover_url) { out.cover_url = r.cover_url; out.cover_source = name; }
    if (out.description && out.cover_url) break;
  }
  if (!out.found && errors) return { ...shape(out), error: 'sources_unavailable' };
  await db.query(
    `INSERT INTO book_metadata (isbn, found, title, authors, description, description_source, cover_url, cover_source, publisher, published, pages, fetched_at, series, series_no)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (isbn) DO UPDATE SET found = EXCLUDED.found, title = EXCLUDED.title, authors = EXCLUDED.authors,
       -- A description staff wrote (C28) stays until staff change it.
       description = CASE WHEN book_metadata.description_source = 'staff' THEN book_metadata.description ELSE EXCLUDED.description END,
       description_source = CASE WHEN book_metadata.description_source = 'staff' THEN 'staff' ELSE EXCLUDED.description_source END, cover_url = EXCLUDED.cover_url, cover_source = EXCLUDED.cover_source,
       publisher = EXCLUDED.publisher, published = EXCLUDED.published, pages = EXCLUDED.pages, fetched_at = EXCLUDED.fetched_at,
       series = EXCLUDED.series, series_no = EXCLUDED.series_no`,
    [isbn, out.found, out.title, out.authors, out.description, out.description_source, out.cover_url, out.cover_source, out.publisher, out.published, out.pages, now, out.series, out.series_no]);
  return shape(out);
}

const CREDIT = { openlibrary: 'Open Library', googlebooks: 'Google Books', isbndb: 'ISBNdb', staff: 'PaperBackSwap' };
function shape(r) {
  return {
    isbn: r.isbn, found: !!r.found, title: r.title, authors: r.authors, publisher: r.publisher, published: r.published, pages: r.pages == null ? null : Number(r.pages),
    description: cleanText(r.description), descriptionCredit: CREDIT[r.description_source] || null,
    coverUrl: r.cover_url, coverCredit: CREDIT[r.cover_source] || null,
    series: r.series || null, seriesNo: r.series_no == null ? null : Number(r.series_no),
  };
}

/** Average rating and the newest reviews for a book (our members only). */
export async function reviewsFor(db, workId, limit = 20) {
  const r = one(await db.query(`SELECT ratings, average FROM work_ratings WHERE work_id = $1`, [workId]));
  const list = await db.query(
    `SELECT r.id, r.rating, r.body, r.created_at, coalesce(m.nickname, m.first_name) AS by,
            (SELECT count(*)::int FROM review_helpful h WHERE h.review_id = r.id) AS helpful
     FROM reviews r JOIN members m ON m.id = r.member_id
     WHERE r.work_id = $1 AND NOT r.hidden ORDER BY r.created_at DESC LIMIT $2`, [workId, limit]);
  return { ratings: r ? Number(r.ratings) : 0, average: r ? Number(r.average) : null, reviews: list.map((x) => ({ id: Number(x.id), rating: x.rating, body: x.body, by: x.by, helpful: x.helpful, on: new Date(x.created_at).toISOString().slice(0, 10) })) };
}
