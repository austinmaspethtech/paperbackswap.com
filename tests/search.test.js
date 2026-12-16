// Find Books search against in-memory Postgres with the real trigram indexes. Sample catalog rows.
import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { searchBooks, normalize } from '../src/server/search.js';
import { handle } from '../src/server/api.js';

let h;
const titles = async (q, opts) => (await searchBooks(h.db, q, opts)).map((b) => b.title);

beforeAll(async () => {
  h = await freshDb();
  const sender = await h.member('sender');
  for (const [t, a] of [
    ['To Kill a Mockingbird', 'Harper Lee'], ['Go Set a Watchman', 'Harper Lee'], ['Pride and Prejudice', 'Jane Austen'],
    ['The Hobbit', 'J.R.R. Tolkien'], ['Where the Crawdads Sing', 'Delia Owens'], ['Salt, Fat, Acid, Heat', 'Samin Nosrat'],
    ['The Body Keeps the Score', 'Bessel van der Kolk'], ['Mad Mabel', 'Sally Hepworth'], ['The Backyard Homestead', 'Sample Author'], ['Homesteading', 'Sample Author'],
  ]) {
    const { isbn } = await h.work(t, 'paperback', a);
    if (t === 'The Hobbit') await h.post(sender, isbn);
  }
});

describe('Find Books search', () => {
  it('finds the whole title, any case, and with the spacing members actually type', async () => {
    expect((await titles('to kill a mocking bird'))[0]).toBe('To Kill a Mockingbird');
    expect((await titles('TO KILL A MOCKINGBIRD'))[0]).toBe('To Kill a Mockingbird');
    expect((await titles('saltfat acid heat'))[0]).toBe('Salt, Fat, Acid, Heat');
  });

  it('finds part of a title, partial words and words in any order', async () => {
    expect(await titles('mocking')).toContain('To Kill a Mockingbird');
    expect(await titles('kill mock')).toContain('To Kill a Mockingbird');
    expect(await titles('crawdad')).toContain('Where the Crawdads Sing');
    expect(await titles('score body')).toContain('The Body Keeps the Score');
  });

  it('finds authors, last names only, and close misspellings', async () => {
    expect(await titles('harper lee')).toEqual(expect.arrayContaining(['To Kill a Mockingbird', 'Go Set a Watchman']));
    expect(await titles('austen')).toEqual(['Pride and Prejudice']);
    expect(await titles('tolkein')).toContain('The Hobbit');
    expect(await titles('pride and prejudise')).toContain('Pride and Prejudice');
    expect(await titles('hobit')).toEqual(['The Hobbit']); // QA round 1: not the Homestead books too
  });

  it('goes straight to a book by ISBN, filters to available copies, and ignores junk', async () => {
    const [hobbit] = await searchBooks(h.db, 'hobbit');
    expect(await titles(hobbit.isbn)).toEqual(['The Hobbit']);
    expect(await titles(`${hobbit.isbn.slice(0, 3)}-${hobbit.isbn.slice(3)}`)).toEqual(['The Hobbit']);
    expect(hobbit.copies).toBe(1);
    expect(await titles('harper', { available: true })).toEqual([]);
    expect(await titles('a')).toEqual([]);
    expect(await titles('100%_\\')).toEqual([]);
    expect(normalize('  To-Kill, a  MOCKING bird! ').squashed).toBe('tokillamockingbird');
  });

  it('is open to everyone through the API', async () => {
    const res = await handle(new Request('https://pbs.example.test/api/search?q=mocking%20bird'), { db: h.db });
    expect(res.status).toBe(200);
    expect((await res.json())[0].title).toBe('To Kill a Mockingbird');
  });
});
