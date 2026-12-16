// The import of the old site's export, rehearsed on invented Sample rows shaped like a guessed old schema.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { parseCsv, importAll } from '../src/server/importer.js';
import { placeInLine, balances, moveRequestTo } from '../src/server/club.js';

let h;
beforeEach(async () => { h = await freshDb(); });

const files = () => ({
  members: parseCsv(`MemberID,Email,FirstName,LastName,ScreenName,JoinDate,Password,Address1,City,State,Zip
101,Sample.One@Example.test,Sample,One,BookLover,2005-03-01,$1$oldhash,1 Sample Lane,Macon,GA,31201
102,sample-two@example.test,Sample,Two,booklover,2010-07-15,,2 Sample Lane,Boise,ID,83702
103,not-an-email,Sample,Bad,,2011-01-01,,,,,
104,SAMPLE.ONE@example.test,Sample,Dupe,,2012-01-01,,,,,`),
  memberships: parseCsv(`member_id,membership_type,start_date,end_date
101,Standard,2026-01-01,2027-01-01
102,A la Carte,2026-01-01,2027-01-01`),
  balances: parseCsv(`member_id,credits,free_swaps,pbs_money
101,7,0,$12.34
102,2,3,0.99`),
  books: parseCsv(`isbn,title,author,binding,category
0141439513,Pride and Prejudice,Jane Austen,Mass Market Paperback,Classics
9780141439518,Pride and Prejudice,Jane Austen,Paperback,Classics
9780061120084,"To Kill a Mockingbird",Harper Lee,Trade Paperback,Classics
12345,Broken,Nobody,,`),
  bookshelf: parseCsv(`member_id,isbn,condition,date_posted
102,9780061120084,"Like new, ""no marks""",2026-11-01`),
  wishlist: parseCsv(`member_id,isbn,date_added,on_hold
101,9780141439518,2019-05-01,0
102,0141439513,2018-01-01,1`),
  requests: parseCsv(`request_id,isbn,requester_id,sender_id,status,request_date,accept_date,mail_date
9001,9780061120084,101,102,Mailed,2026-12-01,2026-12-02,2026-12-03
9002,9780061120084,101,102,Completed,2025-01-01,,`),
  reviews: parseCsv(`member_id,isbn,rating,review,date
101,9780061120084,5,"A sample review, with a comma.",2020-02-02
102,9780061120084,9,bad,2020-02-02`),
});

describe('CSV parsing', () => {
  it('handles quotes, commas and newlines inside fields, and messy headers', () => {
    const rows = parseCsv('﻿Member ID,Note\r\n1,"a, ""quoted""\nline"\r\n2,plain\r\n');
    expect(rows).toEqual([{ member_id: '1', note: 'a, "quoted"\nline' }, { member_id: '2', note: 'plain' }]);
  });
});

describe('importing the old export', () => {
  it('rehearses without saving anything', async () => {
    const r = await importAll(h.db, files(), { dryRun: true });
    expect(r.counts.members).toBe(2);
    expect(r.ok).toBe(true);
    expect(await h.db.query('SELECT 1 FROM members')).toHaveLength(0);
  });

  it('brings over members, balances to the cent, books, shelves, wish-list places, open requests and reviews', async () => {
    const r = await importAll(h.db, files(), { dryRun: false });
    expect(r.counts).toMatchObject({ members: 2, addresses: 2, memberships: 1, works: 2, editions: 2, bookshelf: 1, wishes: 2, open_requests: 1, reviews: 1 });
    expect(r.reconciliation).toMatchObject({ checked: 2, differences: [] });
    expect(r.skipped.map((s) => s.why)).toEqual(expect.arrayContaining(['no valid email', 'duplicate email', 'bad ISBN', 'rating not 1 to 5']));

    const [one] = await h.db.query(`SELECT id, email, nickname, password_scheme FROM members WHERE legacy_id = 101`);
    expect(one).toMatchObject({ email: 'sample.one@example.test', nickname: 'BookLover', password_scheme: 'legacy' });
    const [two] = await h.db.query(`SELECT id, nickname FROM members WHERE legacy_id = 102`);
    expect(two.nickname).toBeNull(); // "booklover" was taken (case-insensitive)
    expect(await balances(h.db, Number(one.id))).toEqual({ credits: 7, freeSwaps: 0, moneyCents: 1234 });

    // Both Pride and Prejudice ISBNs are one book; the older wish (102, on hold) keeps its date.
    const [w] = await h.db.query(`SELECT work_id FROM editions WHERE isbn = '9780141439518'`);
    expect(await placeInLine(h.db, Number(one.id), Number(w.work_id))).toBe(1); // 102 is on hold

    // The open request works under the new rules: marking it received pays the sender.
    const [req] = await h.db.query(`SELECT id, status FROM requests`);
    expect(req.status).toBe('mailed');
    await moveRequestTo(h.db, Number(one.id), Number(req.id), 'received');
    expect((await balances(h.db, Number(two.id))).credits).toBe(3);
  });

  it('refuses to double balances if run twice', async () => {
    await importAll(h.db, { balances: [] , members: files().members }, { dryRun: false });
    await expect(importAll(h.db, files(), { dryRun: false })).rejects.toThrow();
  });
});
