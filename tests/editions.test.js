import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { bookExtras, setWishFormats, linkJourney, mostTraveled, journey, editionAlerts } from '../src/server/editions.js';
import { parseSeries } from '../src/lib/series.js';
import { offerCopy } from '../src/server/club.js';

let h;
beforeEach(async () => { h = await freshDb(); });

async function edition(workId, format, n) {
  const core = '9790' + String(900000 + n).padStart(8, '0');
  const sum = [...core].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  const isbn = core + ((10 - (sum % 10)) % 10);
  await h.db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3)`, [isbn, workId, format]);
  return isbn;
}

describe('editions and series (C23)', () => {
  it('reads series names the way the book sources write them', () => {
    expect(parseSeries('Outlander ; 3')).toEqual({ name: 'Outlander', no: 3 });
    expect(parseSeries('Discworld #7')).toEqual({ name: 'Discworld', no: 7 });
    expect(parseSeries('The Expanse (Book 2)')).toEqual({ name: 'The Expanse', no: 2 });
    expect(parseSeries('Wheel of Time')).toEqual({ name: 'Wheel of Time', no: null });
    expect(parseSeries('')).toBeNull();
  });

  it('lists every edition, the copies you can pick, and the next book in the series', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    const one = await h.work('Sample Saga One');
    const hc = await edition(one.workId, 'hardcover', 1);
    const two = await h.work('Sample Saga Two');
    await h.db.query(`UPDATE works SET series = 'Sample Saga', series_no = 1 WHERE id = $1`, [one.workId]);
    await h.db.query(`UPDATE works SET series = 'sample saga', series_no = 2 WHERE id = $1`, [two.workId]);
    const c1 = await h.post(b, one.isbn);
    await h.post(b, hc);
    const x = await bookExtras(h.db, one.isbn, a);
    expect(x.editions.map((e) => [e.format, e.free, e.isThis])).toEqual([['paperback', 1, true], ['hardcover', 1, false]]);
    expect(x.copies.map((c) => c.format)).toEqual(['paperback', 'hardcover']);
    expect(x.copies[0]).toMatchObject({ id: c1, homes: 1 });
    expect(x.series.next).toMatchObject({ workId: two.workId, no: 2 });
    expect(x.series.books.map((s) => s.isThis)).toEqual([true, false]);
    // Your own copies aren't offered back to you.
    expect((await bookExtras(h.db, one.isbn, b)).copies).toEqual([]);
  });

  it('fills a series from the book sources once', async () => {
    const w = await h.work('Sample Mystery Three');
    await h.db.query(`INSERT INTO book_metadata (isbn, found, series, series_no, fetched_at) VALUES ($1, true, 'Sample Detective', 3, now())`, [w.isbn]);
    const x = await bookExtras(h.db, w.isbn);
    expect(x.series).toMatchObject({ name: 'Sample Detective', no: 3 });
    const [row] = await h.db.query(`SELECT series, series_no FROM works WHERE id = $1`, [w.workId]);
    expect(row).toEqual({ series: 'Sample Detective', series_no: 3 });
  });

  it('offers a copy only to wishes that take its edition, and tells the others', async () => {
    const poster = await h.member('poster'); const picky = await h.member('picky'); const easy = await h.member('easy');
    const w = await h.work('Sample Wanted');
    const hc = await edition(w.workId, 'hardcover', 2);
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, '2026-01-01'), ($3, $2, '2026-02-01')`, [picky, w.workId, easy]);
    await setWishFormats(h.db, picky, w.workId, ['paperback']);
    const copy = await h.post(poster, hc);
    const r = await offerCopy(h.db, copy);
    expect(r.done).toBe('offered');
    const [o] = await h.db.query(`SELECT member_id FROM wish_offers WHERE copy_id = $1`, [copy]);
    expect(Number(o.member_id)).toBe(easy);
    // With only the picky wish left, the copy goes unoffered and the picky member hears about it once.
    await h.db.query(`DELETE FROM wish_offers`); await h.db.query(`DELETE FROM wishes WHERE member_id = $1`, [easy]);
    expect((await offerCopy(h.db, copy)).done).toBe('nobody');
    expect(await editionAlerts(h.db, copy)).toBe(1);
    expect(await editionAlerts(h.db, copy)).toBe(0);
    expect(await h.lastMail(picky, 'edition_posted')).toMatchObject({ format: 'hardcover', wanted: ['paperback'] });
    // Every format ticked means any edition again.
    expect((await setWishFormats(h.db, picky, w.workId, ['paperback', 'hardcover', 'audio_cd', 'other'])).formats).toBeNull();
    await expect(setWishFormats(h.db, picky, w.workId, ['scroll'])).rejects.toThrow();
  });

  it('follows a copy from home to home for Most Traveled Copies', async () => {
    const [a, b, c] = [await h.member('a'), await h.member('b'), await h.member('c')];
    const w = await h.work('Sample Wanderer');
    let copy = await h.post(a, w.isbn);
    for (const [from, to] of [[a, b], [b, c]]) {
      await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, closed_at) VALUES ($1, $2, $3, 'received', 1, now())`, [copy, to, from]);
      await h.db.query(`UPDATE posted_copies SET removed_at = now() WHERE id = $1`, [copy]);
      const next = await h.post(to, w.isbn);
      await linkJourney(h.db, to, w.isbn, next);
      copy = next;
    }
    // Posting another copy of the same book doesn't count twice.
    const extra = await h.post(c, w.isbn);
    expect(await linkJourney(h.db, c, w.isbn, extra)).toBe(0);
    const top = await mostTraveled(h.db);
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ copyId: copy, homes: 3, title: 'Sample Wanderer' });
    expect(await journey(h.db, copy)).toHaveLength(3);
  });
});
