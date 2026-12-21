import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { genres, browseBooks, saveSearch, mySearches, changeSearch, savedSearchAlerts } from '../src/server/browse.js';
import { searchBooks } from '../src/server/search.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-10T12:00:00Z');

describe('browsing (C22)', () => {
  it('lists genres, Just Posted newest first, most wished, and filters', async () => {
    const a = await h.member('a');
    const m1 = await h.work('Sample Mystery One');
    const m2 = await h.work('Sample Mystery Two', 'hardcover');
    const r1 = await h.work('Sample Romance');
    await h.db.query(`UPDATE works SET genre = 'Mystery' WHERE id IN ($1, $2)`, [m1.workId, m2.workId]);
    await h.db.query(`UPDATE works SET genre = 'Romance' WHERE id = $1`, [r1.workId]);
    await h.post(a, m1.isbn, new Date(Date.now() - 3 * 864e5));
    await h.post(a, m2.isbn, new Date(Date.now() - 864e5));
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, now())`, [a, r1.workId]);

    expect(await genres(h.db)).toEqual([{ genre: 'Mystery', books: 2 }, { genre: 'Romance', books: 1 }]);
    const justPosted = await browseBooks(h.db, { sort: 'new' });
    expect(justPosted.books.map((b) => b.title)).toEqual(['Sample Mystery Two', 'Sample Mystery One']);
    expect((await browseBooks(h.db, { sort: 'wished' })).books[0].title).toBe('Sample Romance');
    expect((await browseBooks(h.db, { sort: 'title', genre: 'Mystery', format: 'hardcover' })).books.map((b) => b.title)).toEqual(['Sample Mystery Two']);
    expect((await browseBooks(h.db, { sort: 'title', available: true })).books).toHaveLength(2);
  });
});

describe('saved searches', () => {
  it('saves, lists, turns alerts off and removes', async () => {
    const a = await h.member('a');
    await expect(saveSearch(h.db, a, {})).rejects.toMatchObject({ code: 'search_too_wide' });
    const s = await saveSearch(h.db, a, { q: 'mockingbird', format: 'paperback' }, T0);
    expect(s.label).toBe('“mockingbird”, paperback');
    await saveSearch(h.db, a, { q: 'mockingbird', format: 'paperback' }, T0); // same again: no duplicate
    expect(await mySearches(h.db, a)).toHaveLength(1);
    await changeSearch(h.db, a, s.id, { notify: false });
    expect((await mySearches(h.db, a))[0].notify).toBe(false);
    await changeSearch(h.db, a, s.id, { remove: true });
    expect(await mySearches(h.db, a)).toHaveLength(0);
  });

  it('emails a member once when a matching book is posted by someone else', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    const { isbn, workId } = await h.work('Sample Mockingbird Song');
    await h.db.query(`UPDATE works SET genre = 'Fiction' WHERE id = $1`, [workId]);
    await saveSearch(h.db, a, { q: 'mockingbird' }, T0);
    await saveSearch(h.db, a, { genre: 'Fiction' }, T0);
    await h.post(a, isbn, new Date('2026-12-11T12:00:00Z')); // their own posting doesn't count
    expect(await savedSearchAlerts(h.db, new Date('2026-12-11T13:00:00Z'))).toEqual({ members: 0 });
    await h.post(b, isbn, new Date('2026-12-12T12:00:00Z'));
    expect(await savedSearchAlerts(h.db, new Date('2026-12-12T13:00:00Z'))).toEqual({ members: 1 });
    const mail = await h.lastMail(a, 'saved_search_match');
    expect(mail.matches.map((m) => m.label)).toEqual(['“mockingbird”', 'Fiction']);
    expect(await savedSearchAlerts(h.db, new Date('2026-12-13T13:00:00Z'))).toEqual({ members: 0 }); // already told
  });
});

describe('Author A to Z (Liese, Dec 16)', () => {
  it('sorts by the author’s last name', async () => {
    await h.work('Sample Z Title', 'paperback', 'Ann Zimmer');
    await h.work('Sample A Title', 'paperback', 'Bob Adams');
    await h.work('Sample M Title', 'paperback', 'Cy Miller');
    const r = await browseBooks(h.db, { sort: 'author' });
    expect(r.books.map((b) => b.author)).toEqual(['Bob Adams', 'Cy Miller', 'Ann Zimmer']);
    expect((await browseBooks(h.db, { sort: 'title' })).books.map((b) => b.title)).toEqual(['Sample A Title', 'Sample M Title', 'Sample Z Title']);
  });
});

describe('Grant a Special Wish (Austin, Dec 16)', () => {
  it('lists the longest-waiting wishes nobody can fill yet, oldest first', async () => {
    const a = await h.member('a'); const b = await h.member('b'); const s = await h.member('s');
    const old = await h.work('Sample Old Wish');
    const newer = await h.work('Sample Newer Wish');
    const filled = await h.work('Sample Has A Copy');
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, '2022-03-01'), ($3, $2, '2025-01-01'), ($1, $4, '2024-06-01'), ($3, $5, '2020-01-01')`,
      [a, old.workId, b, newer.workId, filled.workId]);
    await h.post(s, filled.isbn);
    const r = await browseBooks(h.db, { sort: 'longwait' });
    expect(r.books.map((x) => x.title)).toEqual(['Sample Old Wish', 'Sample Newer Wish']);
    expect(r.books[0]).toMatchObject({ waitingSince: '2022-03-01', wishers: 2, copies: 0 });
  });
});

describe('leave out a genre and match a publisher (staff to-do #12, #13)', () => {
  it('filters browse and search', async () => {
    const m1 = await h.work('Sample Mystery One');
    const r1 = await h.work('Sample Romance One');
    await h.db.query(`UPDATE works SET genre = 'Mystery' WHERE id = $1`, [m1.workId]);
    await h.db.query(`UPDATE works SET genre = 'Romance' WHERE id = $1`, [r1.workId]);
    expect((await browseBooks(h.db, { sort: 'title', notGenre: 'Romance' })).books.map((b) => b.title)).toEqual(['Sample Mystery One']);
    await h.db.query(`INSERT INTO book_metadata (isbn, found, publisher, fetched_at) VALUES ($1, true, 'Sample Penguin House', now()), ($2, true, 'Other Press', now())`, [m1.isbn, r1.isbn]);
    const titles = async (mode, publisher) => (await browseBooks(h.db, { sort: 'title', publisher, pubMode: mode })).books.map((b) => b.title);
    expect(await titles('exact', 'sample penguin house')).toEqual(['Sample Mystery One']);
    expect(await titles('exact', 'penguin')).toEqual([]);
    expect(await titles('begins', 'sample pen')).toEqual(['Sample Mystery One']);
    expect(await titles('begins', 'penguin')).toEqual([]);
    expect(await titles('includes', 'penguin')).toEqual(['Sample Mystery One']);
    const found = await searchBooks(h.db, 'sample', { notGenre: 'Romance', publisher: 'penguin' });
    expect(found.map((b) => b.title)).toEqual(['Sample Mystery One']);
    expect((await searchBooks(h.db, 'sample', { notGenre: 'Mystery' })).map((b) => b.title)).toEqual(['Sample Romance One']);
  });
});
