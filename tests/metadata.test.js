// ISBN lookups with fake sources (no network): order, fallback, caching, cleaning. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { toIsbn13, cleanText, lookupBook, SOURCES, reviewsFor } from '../src/server/metadata.js';
import { handle } from '../src/server/api.js';

const T0 = new Date('2026-12-10T15:00:00Z');
const ISBN = '9780141439518';
let h;
beforeEach(async () => { h = await freshDb(); });

// A fetch that answers like Open Library and Google Books, counting calls.
function fakeFetch({ ol = true, olDesc = true, google = true, googleStatus = 200 } = {}) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    const ok = (body) => new Response(JSON.stringify(body), { status: 200 });
    if (url.includes('openlibrary.org/search.json')) return ok({ docs: ol ? [{ key: '/works/OL66554W', title: 'Pride and Prejudice', author_name: ['Jane Austen'], cover_i: 14348537, publisher: ['Penguin'], first_publish_year: 1813 }] : [] });
    if (url.includes('openlibrary.org/works/')) return ok(olDesc ? { description: { value: 'A sample description from Open Library.' } } : {});
    if (url.includes('googleapis.com')) {
      if (googleStatus !== 200) return new Response('{}', { status: googleStatus });
      return ok(google ? { items: [{ volumeInfo: { title: 'Pride and Prejudice', authors: ['Jane Austen'], description: '<p>Sample <b>Google</b> text &amp; more.</p>', pageCount: 480, imageLinks: { thumbnail: 'http://books.google.com/x?id=1&edge=curl' } } }] } : {});
    }
    return new Response('', { status: 404 });
  };
  f.calls = calls;
  return f;
}

describe('ISBN helpers', () => {
  it('turns ISBN-10s into ISBN-13s and rejects bad ones', () => {
    expect(toIsbn13('0-14-143951-3')).toBe(ISBN);
    expect(toIsbn13(ISBN)).toBe(ISBN);
    expect(toIsbn13('0141439514')).toBeNull();
  });
  it('cleans HTML out of descriptions and trims long ones at a word', () => {
    expect(cleanText('<p>Sample <b>Google</b> text &amp; more.</p>')).toBe('Sample Google text & more.');
    expect(cleanText('word '.repeat(1000), 50).endsWith('…')).toBe(true);
    expect(cleanText({ value: 'Open Library style' })).toBe('Open Library style');
  });
});

describe('lookupBook', () => {
  it('uses Open Library first and saves the result so it is only fetched once', async () => {
    const f = fakeFetch();
    const a = await lookupBook(h.db, ISBN, { fetch: f, now: T0 });
    expect(a).toMatchObject({ found: true, title: 'Pride and Prejudice', authors: 'Jane Austen', descriptionCredit: 'Open Library', coverUrl: 'https://covers.openlibrary.org/b/id/14348537-L.jpg' });
    expect(f.calls.some((u) => u.includes('googleapis'))).toBe(false);
    const n = f.calls.length;
    await lookupBook(h.db, '0141439513', { fetch: f, now: T0 });
    expect(f.calls.length).toBe(n);
  });

  it('falls back to Google Books for a missing description, and credits each source', async () => {
    const f = fakeFetch({ olDesc: false });
    const a = await lookupBook(h.db, ISBN, { fetch: f, now: T0 });
    expect(a).toMatchObject({ description: 'Sample Google text & more.', descriptionCredit: 'Google Books', coverCredit: 'Open Library', pages: 480 });
  });

  it('keeps going when a source is over its limit, and does not cache an error', async () => {
    const f = fakeFetch({ ol: false, googleStatus: 429 });
    const a = await lookupBook(h.db, ISBN, { fetch: f, now: T0 });
    expect(a).toMatchObject({ found: false, error: 'sources_unavailable' });
    expect(await h.db.query('SELECT 1 FROM book_metadata')).toHaveLength(0);
  });

  it('remembers a book nobody has for a week, then looks again', async () => {
    const f = fakeFetch({ ol: false, google: false });
    expect((await lookupBook(h.db, ISBN, { fetch: f, now: T0 })).found).toBe(false);
    const n = f.calls.length;
    await lookupBook(h.db, ISBN, { fetch: f, now: new Date(T0.getTime() + 6 * 864e5) });
    expect(f.calls.length).toBe(n);
    await lookupBook(h.db, ISBN, { fetch: f, now: new Date(T0.getTime() + 8 * 864e5) });
    expect(f.calls.length).toBeGreaterThan(n);
  });

  it('sends the GOOGLE_BOOKS_KEY secret to Google Books only when it is set', async () => {
    const f = fakeFetch();
    await SOURCES.googlebooks(ISBN, { fetch: f, env: { GOOGLE_BOOKS_KEY: 'sample-key' } });
    await SOURCES.googlebooks(ISBN, { fetch: f, env: {} });
    expect(f.calls[0]).toContain('&key=sample-key');
    expect(f.calls[1]).not.toContain('key=');
  });

  it('only calls ISBNdb when a key is set', async () => {
    const f = fakeFetch({ ol: false, google: false });
    expect(await SOURCES.isbndb(ISBN, { fetch: f, env: {} })).toBeNull();
    expect(f.calls).toHaveLength(0);
  });
});

describe('reviews and the public API', () => {
  it('averages our members’ ratings and leaves hidden reviews out', async () => {
    const { workId } = await h.work();
    for (const [name, rating, hidden] of [['a', 5, false], ['b', 4, false], ['c', 1, true]]) {
      const m = await h.member(name);
      await h.db.query(`INSERT INTO reviews (work_id, member_id, rating, body, hidden) VALUES ($1, $2, $3, 'Sample review', $4)`, [workId, m, rating, hidden]);
    }
    const r = await reviewsFor(h.db, workId);
    expect(r).toMatchObject({ ratings: 2, average: 4.5 });
    expect(r.reviews).toHaveLength(2);
  });

  it('serves book details to anyone, without signing in', async () => {
    const res = await handle(new Request(`https://pbs.example.test/api/books/${ISBN}`), { db: h.db, fetch: fakeFetch(), now: T0 });
    expect(res.status).toBe(200);
    expect((await res.json()).title).toBe('Pride and Prejudice');
    expect((await handle(new Request('https://pbs.example.test/api/books/1234567890'), { db: h.db, fetch: fakeFetch(), now: T0 })).status).toBe(400);
  });
});
