import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { postWithoutIsbn, setCopyNote, clubNumber, myShelf } from '../src/server/member.js';
import { setShelfHold } from '../src/server/account.js';
import { bookStatus } from '../src/server/club.js';
import { isValidIsbn } from '../src/lib/rules.js';
import { toIsbn13, lookupBook } from '../src/server/metadata.js';
import { bookCode } from '../src/lib/scan.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-10T12:00:00Z');

describe('posting (C24)', () => {
  it('gives books with no ISBN a club number that every ISBN path accepts', async () => {
    const n = clubNumber(1);
    expect(n).toMatch(/^29\d{11}$/);
    expect(isValidIsbn(n)).toBe(true);
    expect(toIsbn13(n)).toBe(n);
    // Nothing is looked up outside for a club number.
    const info = await lookupBook(h.db, n, { fetch: () => { throw new Error('should not fetch'); } });
    expect(info.found).toBe(false);
  });

  it('posts by title and author, and the same old book shares one number', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    const first = await postWithoutIsbn(h.db, a, { title: ' Sample  Old Book ', author: 'Sample Writer', now: T0 });
    const second = await postWithoutIsbn(h.db, b, { title: 'sample old book', author: 'SAMPLE WRITER', now: T0 });
    expect(second.clubNumber).toBe(first.clubNumber);
    const hard = await postWithoutIsbn(h.db, b, { title: 'Sample Old Book', author: 'Sample Writer', format: 'hardcover', now: T0 });
    expect(hard.clubNumber).not.toBe(first.clubNumber);
    const [w] = await h.db.query(`SELECT count(DISTINCT work_id)::int AS n FROM editions WHERE isbn LIKE '29%'`);
    expect(w.n).toBe(1);
    await expect(postWithoutIsbn(h.db, a, { title: 'x', author: '' })).rejects.toThrow('need_title_author');
  });

  it('edits a condition note until someone asks for the copy', async () => {
    const a = await h.member('a'); const b = await h.member('b', { credits: 3 });
    const w = await h.work('Sample Notes');
    const copy = await h.post(a, w.isbn);
    expect((await setCopyNote(h.db, a, copy, '  Like new, a little  shelf wear ')).note).toBe('Like new, a little shelf wear');
    expect((await myShelf(h.db, a))[0].note).toBe('Like new, a little shelf wear');
    await expect(setCopyNote(h.db, b, copy, 'not mine')).rejects.toThrow();
    await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, credits_held) VALUES ($1, $2, $3, 1)`, [copy, b, a]);
    await expect(setCopyNote(h.db, a, copy, 'changed')).rejects.toThrow('note_locked');
  });

  it('pauses only the shelf: books can’t be requested, wishes still get offers', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    const mine = await h.work('Sample On My Shelf');
    const theirs = await h.work('Sample I Want');
    await h.post(a, mine.isbn);
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, now())`, [b, mine.workId]);
    await setShelfHold(h.db, a, true, T0);
    expect((await bookStatus(h.db, b, mine.isbn)).copiesFree).toBe(0);
    // a's own wish still gets offered a copy while the shelf is paused.
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, now())`, [a, theirs.workId]);
    const { offerCopy } = await import('../src/server/club.js');
    const c = await h.post(b, theirs.isbn);
    expect((await offerCopy(h.db, c, T0)).done).toBe('offered');
    // Opening the shelf again offers a's book to b, who was waiting.
    const r = await setShelfHold(h.db, a, false, T0);
    expect(r).toEqual({ shelfHold: false, offered: 1 });
  });

  it('only takes book barcodes from the scanner', () => {
    expect(bookCode('9780061120084')).toBe('9780061120084');
    expect(bookCode('0012345678905')).toBeNull(); // a grocery barcode
    expect(bookCode('9780061120085')).toBeNull(); // bad check digit
  });
});
