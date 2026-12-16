// Library Sale Helper: which scanned books members wish for, and Unique Wishes.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { checkIsbns, uniqueWishes } from '../src/server/wish-check.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const wish = (m, w, at) => h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3)`, [m, w, at]);

describe('Library Sale Helper', () => {
  it('says who is wishing for scanned books, and flags unique wishes', async () => {
    const [a, b, c, s] = [await h.member('a'), await h.member('b'), await h.member('c'), await h.member('s')];
    const rare = await h.work('Sample Rare Book');
    const popular = await h.work('Sample Popular Book');
    const covered = await h.work('Sample Covered Book');
    const nobody = await h.work('Sample Unwished Book');
    await wish(a, rare.workId, '2019-05-01');
    for (const m of [a, b, c]) await wish(m, popular.workId, '2024-01-01');
    await wish(b, covered.workId, '2025-01-01');
    await h.post(s, covered.isbn);
    const out = await checkIsbns(h.db, [rare.isbn, popular.isbn, covered.isbn, nobody.isbn, '9780000000002', 'junk']);
    const by = Object.fromEntries(out.map((x) => [x.title || x.isbn, x]));
    expect(by['Sample Rare Book']).toMatchObject({ wishers: 1, unique: true, worthIt: true, waitingSince: '2019-05-01', copiesFree: 0 });
    expect(by['Sample Popular Book']).toMatchObject({ wishers: 3, unique: false, worthIt: true });
    expect(by['Sample Covered Book']).toMatchObject({ wishers: 1, copiesFree: 1, worthIt: false });
    expect(by['Sample Unwished Book']).toMatchObject({ wishers: 0, worthIt: false });
    expect(out.find((x) => !x.known)).toMatchObject({ known: false });
    expect(out).toHaveLength(5);

    const u = await uniqueWishes(h.db);
    expect(u.books.map((x) => x.title)).toEqual(['Sample Rare Book']);
  });
});
