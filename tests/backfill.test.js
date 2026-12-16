import { describe, it, expect } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { backfillBatch, serveCover } from '../src/server/backfill.js';

// A pretend Open Library: every ISBN is found with a title; covers exist only for ISBNs ending in 0.
const fakeFetch = (calls) => async (url) => {
  calls.push(String(url));
  if (String(url).includes('covers.openlibrary.org')) return /0-[SML]\.jpg/.test(url) ? new Response(new Uint8Array([1, 2, 3])) : new Response('', { status: 404 });
  if (String(url).includes('openlibrary.org/isbn/')) return new Response(JSON.stringify({ title: 'Sample Found', publishers: ['Sample Press'] }), { headers: { 'content-type': 'application/json' } });
  return new Response('{}', { status: 404 });
};

function fakeR2() {
  const store = new Map();
  return { store, get: async (k) => (store.has(k) ? { body: store.get(k) } : null), put: async (k, v) => { store.set(k, v); } };
}

describe('catalog back-fill (C20)', () => {
  it('looks up books members can see first, a batch at a time, and counts what is left', async () => {
    const h = await freshDb();
    const m = await h.member('a');
    const plain = await h.work('Sample Nobody Has');
    const shelved = await h.work('Sample On A Shelf');
    await h.post(m, shelved.isbn);
    const calls = [];
    const r = await backfillBatch(h.db, { fetch: fakeFetch(calls), limit: 1 });
    expect(r).toMatchObject({ looked: 1, left: 1 });
    const [first] = await h.db.query(`SELECT isbn FROM book_metadata`);
    expect(first.isbn).toBe(shelved.isbn);
    const r2 = await backfillBatch(h.db, { fetch: fakeFetch(calls), limit: 10 });
    expect(r2).toMatchObject({ looked: 1, left: 0 });
    expect((await h.db.query(`SELECT isbn FROM book_metadata WHERE isbn = $1`, [plain.isbn])).length).toBe(1);
  });
});

describe('covers kept in R2', () => {
  it('fetches once from Open Library, then serves from R2', async () => {
    const env = { COVERS: fakeR2() };
    const calls = [];
    const a = await serveCover('/covers/9780000000000-M.jpg', { env, fetch: fakeFetch(calls) });
    expect(a.status).toBe(200);
    const b = await serveCover('/covers/9780000000000-M.jpg', { env, fetch: fakeFetch(calls) });
    expect(b.status).toBe(200);
    expect(calls.length).toBe(1);
    expect(env.COVERS.store.has('covers/9780000000000-M.jpg')).toBe(true);
  });

  it('remembers books with no cover, redirects without R2, and refuses odd paths', async () => {
    const env = { COVERS: fakeR2() };
    const calls = [];
    expect((await serveCover('/covers/9780000000001-M.jpg', { env, fetch: fakeFetch(calls) })).status).toBe(404);
    expect((await serveCover('/covers/9780000000001-M.jpg', { env, fetch: fakeFetch(calls) })).status).toBe(404);
    expect(calls.length).toBe(1);
    const r = await serveCover('/covers/9780000000000-L.jpg', { env: {}, fetch: fakeFetch(calls) });
    expect(r.status).toBe(302);
    expect((await serveCover('/covers/../../etc-M.jpg', { env })).status).toBe(404);
  });
});
