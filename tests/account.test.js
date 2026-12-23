// My Account, Vacation Hold, history, lists, Giving, reviews, Top 100s, Honor Roll. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as acct from '../src/server/account.js';
import * as admin from '../src/server/admin.js';
import { addWish, requestCopy, moveRequestTo, bookStatus, sweep } from '../src/server/club.js';
import { postBook } from '../src/server/member.js';
import { searchBooks } from '../src/server/search.js';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });

describe('My Account', () => {
  it('updates name, nickname, address and email choices, and checks them', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    await acct.updateProfile(h.db, a, { firstName: 'Sample', lastName: 'Reader', nickname: 'SampleRosa' });
    await expect(acct.updateProfile(h.db, b, { firstName: 'Sample', lastName: 'B', nickname: 'samplerosa' })).rejects.toEqual(err('nickname_taken'));
    await expect(acct.updateProfile(h.db, b, { firstName: '', lastName: 'B' })).rejects.toEqual(err('name_needed'));
    await expect(acct.updateProfile(h.db, a, { firstName: 'Sample', lastName: 'Reader', nickname: '' })).rejects.toEqual(err('need_nickname'));
    // Permanent once chosen; only staff change it, and it is logged.
    await expect(acct.updateProfile(h.db, a, { firstName: 'Sample', lastName: 'Reader', nickname: 'SampleNew' })).rejects.toEqual(err('nickname_locked'));
    await acct.updateProfile(h.db, a, { firstName: 'Sample', lastName: 'Reader2', nickname: 'SampleRosa' });
    const staff = await h.member('staffn'); await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
    await acct.updateProfile(h.db, b, { firstName: 'Sample', lastName: 'B', nickname: 'SampleBee' });
    await expect(admin.setNickname(h.db, staff, a, 'samplebee', 'member asked')).rejects.toEqual(err('nickname_taken'));
    await admin.setNickname(h.db, staff, a, 'SampleNew', 'member asked');
    await expect(admin.setNickname(h.db, staff, a, 'SampleNew', 'again')).rejects.toEqual(err('nothing_changed'));
    expect((await acct.account(h.db, a)).nickname).toBe('SampleNew');
    expect((await h.db.query(`SELECT 1 FROM staff_actions WHERE action = 'set_nickname' AND member_id = $1`, [a])).length).toBe(1);
    await expect(acct.updateAddress(h.db, a, { line1: '1 Sample Lane', city: 'Sampleton', state: 'ZZ', zip: '12345' })).rejects.toEqual(err('bad_state'));
    await expect(acct.updateAddress(h.db, a, { line1: '1 Sample Lane', city: 'Sampleton', state: 'GA', zip: '123' })).rejects.toEqual(err('bad_zip'));
    expect((await acct.updateAddress(h.db, a, { line1: 'Unit 1 Box 2', city: 'APO', state: 'ae', zip: '09001' })).military).toBe(true);
    await acct.setPrefs(h.db, a, { digestEmail: false, honorRoll: true });
    const me = await acct.account(h.db, a, T0);
    expect(me).toMatchObject({ nickname: 'SampleNew', prefs: { digestEmail: false, offerEmail: false, honorRoll: true }, address: { state: 'AE', military: true } });
    expect(me.membership.level).toBe('standard');
  });
});

describe('Vacation Hold', () => {
  it('keeps the member’s books from being requested, and offers them when they come back', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader', { credits: 2 });
    const { workId, isbn } = await h.work('Sample Away Book');
    const copy = await h.post(sender, isbn);
    await acct.setVacation(h.db, sender, true, T0);
    await expect(requestCopy(h.db, reader, copy, T0)).rejects.toEqual(err('sender_away'));
    expect((await bookStatus(h.db, reader, isbn)).copiesFree).toBe(0);
    expect((await searchBooks(h.db, 'Sample Away'))[0].copies).toBe(0);
    await addWish(h.db, reader, workId, T0);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM wish_offers`))[0].n).toBe(0);
    const back = await acct.setVacation(h.db, sender, false, T0);
    expect(back.offered).toBe(1);
  });
});

describe('Transaction history', () => {
  it('lists ledger entries in plain words with the book title, and finished swaps', async () => {
    const sender = await h.member('sender');
    const reader = await h.member('reader', { credits: 1 });
    const { isbn } = await h.work('Sample History Book');
    const copy = await h.post(sender, isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', T0);
    await moveRequestTo(h.db, sender, requestId, 'mailed', T0);
    await moveRequestTo(h.db, reader, requestId, 'received', T0);
    const r = await acct.history(h.db, reader);
    expect(r.entries[0]).toMatchObject({ what: 'Requested a book', amount: -1, title: 'Sample History Book' });
    expect(r.swaps[0]).toMatchObject({ side: 'received', status: 'received' });
    expect((await acct.history(h.db, sender)).totals.sent).toBe(1);
    // Each swap names the other person, so the page can sort by person.
    expect(r.swaps[0].person).toMatch(/^(Sender|Sample|sender)|\w\.$|^\w+$/);
    expect(r.swaps[0].person).not.toMatch(/\s\w{2,}$/); // never a full last name
    expect(r.entries[0].person).toEqual(expect.any(String));
    expect((await acct.history(h.db, sender)).swaps[0].person).not.toBe(r.swaps[0].person);
  });
});

describe('Book lists', () => {
  it('keeps Reminder, TBR and Read lists, moves TBR to Read, and emails reminders when the book is posted', async () => {
    const a = await h.member('a');
    const poster = await h.member('poster');
    const { workId, isbn } = await h.work('Sample Listed Book');
    await acct.addToList(h.db, a, { list: 'tbr', workId }, {}, T0);
    await acct.addToList(h.db, a, { list: 'reminder', workId }, {}, T0);
    await acct.addToList(h.db, a, { list: 'read', workId }, {}, T0);
    const lists = await acct.myLists(h.db, a);
    expect(lists.tbr).toHaveLength(0);
    expect(lists.read).toHaveLength(1);
    expect(lists.reminder).toHaveLength(1);
    await expect(acct.addToList(h.db, a, { list: 'nope', workId })).rejects.toEqual(err('bad_request'));
    await postBook(h.db, poster, isbn, { now: T0 });
    expect(await h.lastMail(a, 'reminder_posted')).toMatchObject({ title: 'Sample Listed Book' });
    await acct.removeFromList(h.db, a, lists.read[0].id);
    expect((await acct.myLists(h.db, a)).read).toHaveLength(0);
  });
});

describe('Giving', () => {
  it('gives credits or PBS Money to a cause, never more than the member has', async () => {
    const a = await h.member('a', { credits: 3, moneyCents: 500 });
    const [c] = await h.db.query(`INSERT INTO causes (slug, name) VALUES ('sample-school', 'Sample School Library') RETURNING id`);
    await acct.give(h.db, a, { causeId: c.id, kind: 'credit', amount: 2, inMemoryOf: 'Sample Grandma' }, T0);
    await expect(acct.give(h.db, a, { causeId: c.id, kind: 'credit', amount: 2 }, T0)).rejects.toEqual(err('not_enough_to_give'));
    await acct.give(h.db, a, { causeId: c.id, kind: 'money_cents', amount: 250 }, T0);
    expect(await h.credits(a)).toMatchObject({ credits: 1, moneyCents: 250 });
    expect((await acct.causes(h.db))[0]).toMatchObject({ credits: 2, moneyCents: 250, givers: 1 });
  });
});

describe('Reviews, Top 100s, Honor Roll', () => {
  it('writes, edits and removes a review; lists most wished and opted-in senders', async () => {
    const a = await h.member('a', { credits: 1 });
    const s = await h.member('s');
    const { workId, isbn } = await h.work('Sample Reviewed Book');
    await expect(acct.writeReview(h.db, a, workId, { rating: 9 })).rejects.toEqual(err('bad_rating'));
    await acct.writeReview(h.db, a, workId, { rating: 4, body: 'Sample: lovely' }, T0);
    await acct.writeReview(h.db, a, workId, { rating: 5, body: 'Sample: even better' }, T0);
    expect(await acct.myReview(h.db, a, workId)).toMatchObject({ rating: 5 });
    await acct.removeReview(h.db, a, workId);
    expect(await acct.myReview(h.db, a, workId)).toBeNull();

    await addWish(h.db, a, workId, T0);
    expect((await acct.top100(h.db)).wished[0]).toMatchObject({ title: 'Sample Reviewed Book', count: 1 });

    const copy = await h.post(s, isbn);
    const now = new Date();
    const offer = (await h.db.query(`SELECT id FROM wish_offers`))[0];
    if (offer) await h.db.query(`UPDATE wish_offers SET status = 'withdrawn' WHERE id = $1`, [offer.id]);
    const { requestId } = await requestCopy(h.db, a, copy, now);
    for (const [who, to] of [[s, 'accepted'], [s, 'mailed'], [a, 'received']]) await moveRequestTo(h.db, who, requestId, to, now);
    expect(await acct.honorRoll(h.db)).toEqual([]);
    await acct.updateProfile(h.db, s, { firstName: 'Sample', lastName: 'S', nickname: 'SampleSender' });
    await acct.setPrefs(h.db, s, { honorRoll: true });
    expect(await acct.honorRoll(h.db)).toEqual([{ nickname: 'SampleSender', mailed: 1 }]);
  });
});

describe('QA round 1 fixes', () => {
  it('closes an open Wish List offer when the member orders another copy of the same book', async () => {
    const a = await h.member('a', { credits: 2 });
    const s1 = await h.member('s1');
    const s2 = await h.member('s2');
    const { workId, isbn } = await h.work('Sample Twice Posted');
    const c1 = await h.post(s1, isbn);
    await addWish(h.db, a, workId, T0); // offered c1 straight away
    const c2 = await h.post(s2, isbn, new Date('2026-12-02T12:00:00Z'));
    await requestCopy(h.db, a, c2, T0);
    const open = await h.db.query(`SELECT copy_id FROM wish_offers WHERE member_id = $1 AND status = 'open'`, [a]);
    expect(open).toHaveLength(0);
    expect(c1).toBeGreaterThan(0);
  });

  it('files a problem report for staff when a book arrives with a problem', async () => {
    const s = await h.member('s');
    const a = await h.member('a', { credits: 1 });
    const { isbn } = await h.work('Sample Problem Book');
    const copy = await h.post(s, isbn);
    const { requestId } = await requestCopy(h.db, a, copy, T0);
    await moveRequestTo(h.db, s, requestId, 'accepted', T0);
    await moveRequestTo(h.db, s, requestId, 'mailed', T0);
    await moveRequestTo(h.db, a, requestId, 'received_with_problem', T0, { problem: 'odor', details: 'Sample: smoky' });
    const [t] = await h.db.query(`SELECT kind, subject, body, request_id FROM support_tickets`);
    expect(t).toMatchObject({ kind: 'problem', body: 'Sample: smoky' });
    expect(t.subject).toContain('smell');
    expect(Number(t.request_id)).toBe(requestId);
  });

  it('shows guests live copy counts and who has the book', async () => {
    const s = await h.member('s');
    const { isbn } = await h.work('Sample Guest View');
    await h.post(s, isbn);
    const st = await bookStatus(h.db, null, isbn);
    expect(st).toMatchObject({ copiesFree: 1, onWishList: false, openRequest: null });
    expect(st.holders[0].name).toBe('Sample s.');
  });
});

describe('QA round 2 fixes', () => {
  it('makes one offer for a new wish even when several copies are free', async () => {
    const a = await h.member('a', { credits: 0 });
    const s1 = await h.member('s1');
    const s2 = await h.member('s2');
    const { workId, isbn } = await h.work('Sample Two Copies');
    await h.post(s1, isbn); await h.post(s2, isbn);
    await addWish(h.db, a, workId, T0);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM wish_offers WHERE member_id = $1 AND status = 'open'`, [a]))[0].n).toBe(1);
  });

  it('the sweep closes offers left open after the wish is gone', async () => {
    const a = await h.member('a');
    const s1 = await h.member('s1');
    const { workId, isbn } = await h.work('Sample Orphan');
    await h.post(s1, isbn);
    await addWish(h.db, a, workId, T0);
    await h.db.query(`DELETE FROM wishes WHERE member_id = $1`, [a]); // leaves wish_id NULL on the open offer
    const out = await sweep(h.db, T0);
    expect(out.orphanOffers).toBe(1);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM wish_offers WHERE status = 'open'`))[0].n).toBe(0);
  });
});

describe('Favorite genres and the one-time email offer (Liese, Dec 17)', () => {
  it('saves genres, and turns the digest and offer emails on once only if left ticked', async () => {
    const a = await h.member('a'), b = await h.member('b'), c = await h.member('c'), imported = await h.member('imp');
    await h.db.query(`UPDATE works SET genre = 'Mystery'`); // no works yet
    const w = await h.work('Genre Book'); await h.db.query(`UPDATE works SET genre = 'Mystery' WHERE id = $1`, [w.workId]);
    const w2 = await h.work('Genre Book 2'); await h.db.query(`UPDATE works SET genre = 'Romance' WHERE id = $1`, [w2.workId]);
    await h.db.query(`UPDATE members SET legacy_id = 77 WHERE id = $1`, [imported]);
    expect((await acct.account(h.db, a)).genreEmailOffer).toBe(true);
    expect((await acct.account(h.db, imported)).genreEmailOffer).toBe(false);
    await expect(acct.setFavoriteGenres(h.db, a, { genres: ['Nope'], emails: true })).rejects.toEqual(err('bad_request'));
    const r = await acct.setFavoriteGenres(h.db, a, { genres: ['Mystery', 'Romance', 'Mystery'], emails: true });
    expect(r).toMatchObject({ favoriteGenres: ['Mystery', 'Romance'], emailsTurnedOn: true });
    expect((await acct.account(h.db, a))).toMatchObject({ genreEmailOffer: false, prefs: { digestEmail: true, offerEmail: true } });
    // Unticked: nothing turns on, and it isn't asked again.
    expect((await acct.setFavoriteGenres(h.db, b, { genres: ['Mystery'], emails: false })).emailsTurnedOn).toBe(false);
    expect((await acct.account(h.db, b))).toMatchObject({ genreEmailOffer: false, prefs: { digestEmail: false, offerEmail: false } });
    expect((await acct.setFavoriteGenres(h.db, b, { genres: ['Mystery'], emails: true })).emailsTurnedOn).toBe(false);
    // A member who saved their email choices on purpose is never offered the pre-ticked box.
    const d = await h.member('d');
    await acct.setPrefs(h.db, d, { digestEmail: false, offerEmail: false });
    expect((await acct.account(h.db, d)).genreEmailOffer).toBe(false);
    expect((await acct.setFavoriteGenres(h.db, d, { genres: ['Mystery'], emails: true })).emailsTurnedOn).toBe(false);
    // No genres chosen yet: still not asked, nothing on.
    expect((await acct.setFavoriteGenres(h.db, c, { genres: [], emails: true })).emailsTurnedOn).toBe(false);
    expect((await acct.account(h.db, c)).genreEmailOffer).toBe(true);
    // Imported members are never switched on this way.
    expect((await acct.setFavoriteGenres(h.db, imported, { genres: ['Mystery'], emails: true })).emailsTurnedOn).toBe(false);
    expect((await acct.account(h.db, imported)).prefs.digestEmail).toBe(false);
  });

  it('the Digest mentions new books in favorite genres but never sends an email by itself', async () => {
    const email = await import('../src/server/email.js');
    const reader = await h.member('reader'), poster = await h.member('poster');
    const w = await h.work('Fresh Mystery'); await h.db.query(`UPDATE works SET genre = 'Mystery' WHERE id = $1`, [w.workId]);
    await h.post(poster, w.isbn, T0);
    await acct.setFavoriteGenres(h.db, reader, { genres: ['Mystery'], emails: true });
    expect(await email.queueDigests(h.db, new Date(T0.getTime() + 3600e3))).toBe(0); // new books alone: no email
    await h.db.query(`INSERT INTO messages (from_id, to_id, subject, body) VALUES ($1, $2, 'Hi', 'hello')`, [poster, reader]);
    expect(await email.queueDigests(h.db, new Date(T0.getTime() + 3600e3))).toBe(1);
    expect((await h.lastMail(reader, 'daily_digest')).items).toEqual(['1 unread message', '1 new book posted in your favorite genres']);
  });

  it('hides a request canceled inside the sender’s one-hour hidden window', async () => {
    const sender = await h.member('sender2');
    const reader = await h.member('reader2', { credits: 1 });
    const { isbn } = await h.work('Sample Hidden Cancel');
    const copy = await h.post(sender, isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await h.db.query(`UPDATE requests SET sender_sees_at = $2, status = 'canceled_by_requester', closed_at = $3 WHERE id = $1`, [requestId, new Date(T0.getTime() + 36e5), new Date(T0.getTime() + 6e4)]);
    expect((await acct.history(h.db, sender)).swaps).toHaveLength(0);
    expect((await acct.history(h.db, reader)).swaps).toHaveLength(1);
  });
});
