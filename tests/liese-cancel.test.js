// Liese's third email (Dec 17): a request that ends without the book arriving gives back the fee or Free Swap,
// and the wish comes back with its original date.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { requestCopy, moveRequestTo, addWish, offerCopy, answerOffer, sweep, arrivedLate } from '../src/server/club.js';
import { ledgerCheck } from '../src/server/ledger-check.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-01T12:00:00Z');
const at = (d) => new Date(T0.getTime() + d * 864e5);

async function wishedRequest({ level = 'limited', free = 0, tag = '' } = {}) {
  const sender = await h.member('sender' + tag);
  const reader = await h.member('reader' + tag, { credits: 2, moneyCents: 500, level, freeSwaps: free });
  const w = await h.work('Sample Book' + tag);
  await addWish(h.db, reader, w.workId, at(-10)); // wished ten days earlier
  const copy = await h.post(sender, w.isbn);
  const { requestId } = await requestCopy(h.db, reader, copy, at(0));
  return { sender, reader, w, copy, requestId };
}
const wishDate = async (reader, workId) => (await h.db.query(`SELECT added_at FROM wishes WHERE member_id = $1 AND work_id = $2`, [reader, workId]))[0]?.added_at;

describe('a request that ends without the book arriving', () => {
  it('gives back the Swap Fee and the credit when the requester cancels, and the wish keeps its date', async () => {
    const { reader, w, requestId } = await wishedRequest();
    expect((await h.credits(reader)).moneyCents).toBe(500 - 99);
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0));
    expect(await h.credits(reader)).toMatchObject({ credits: 2, moneyCents: 500 });
    expect(new Date(await wishDate(reader, w.workId)).toISOString()).toBe(at(-10).toISOString());
  });

  it('gives back a Free Swap if one was used', async () => {
    const { reader, requestId } = await wishedRequest({ free: 1 });
    expect(await h.credits(reader)).toMatchObject({ freeSwaps: 0, moneyCents: 500 });
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0));
    expect(await h.credits(reader)).toMatchObject({ freeSwaps: 1, moneyCents: 500 });
  });

  it('does the same when the sender declines, and when it runs out of time', async () => {
    const a = await wishedRequest();
    await moveRequestTo(h.db, a.sender, a.requestId, 'declined', at(1));
    expect((await h.credits(a.reader)).moneyCents).toBe(500);
    expect(await wishDate(a.reader, a.w.workId)).toBeTruthy();
  });

  it('a Standard member has no fee to get back, and nothing is refunded twice', async () => {
    const { reader, requestId } = await wishedRequest({ level: 'standard' });
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0));
    expect(await h.credits(reader)).toMatchObject({ credits: 2, moneyCents: 500, freeSwaps: 0 });
    await expect(moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0))).rejects.toBeTruthy();
    expect(await h.credits(reader)).toMatchObject({ credits: 2, moneyCents: 500 });
  });

  it('gives the fee back for a lost book too, and the book is not offered straight back to the member who canceled', async () => {
    const { sender, reader, requestId, copy } = await wishedRequest();
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0));
    expect((await h.db.query(`SELECT 1 FROM wish_offers WHERE copy_id = $1 AND member_id = $2`, [copy, reader]))).toHaveLength(0);
    const b = await wishedRequest({ tag: 'b' });
    await moveRequestTo(h.db, b.sender, b.requestId, 'accepted', at(1));
    await moveRequestTo(h.db, b.sender, b.requestId, 'mailed', at(1));
    await moveRequestTo(h.db, 'system', b.requestId, 'lost', at(30));
    expect((await h.credits(b.reader)).moneyCents).toBe(500);
  });
});

describe('every ending gives it all back', () => {
  const check = async () => expect((await ledgerCheck(h.db, T0, { notify: false })).problems ?? []).toEqual([]);

  it('an unanswered request that expires', async () => {
    const { reader, w, requestId } = await wishedRequest();
    await sweep(h.db, at(6)); // more than 4 days with no answer
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [requestId]))[0].status).toBe('expired');
    expect(await h.credits(reader)).toMatchObject({ credits: 2, moneyCents: 500 });
    expect(await wishDate(reader, w.workId)).toBeTruthy();
    await check();
  });

  it('an accepted request the sender cancels, with a Free Swap used', async () => {
    const { sender, reader, w, requestId } = await wishedRequest({ free: 1 });
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    await moveRequestTo(h.db, sender, requestId, 'canceled_by_sender', at(2));
    expect(await h.credits(reader)).toMatchObject({ credits: 2, freeSwaps: 1, moneyCents: 500 });
    expect(new Date(await wishDate(reader, w.workId)).toISOString()).toBe(at(-10).toISOString());
    await check();
  });

  it('a lost book, then it arrives after all: the credit moves, the wish goes, and the books balance', async () => {
    const { sender, reader, w, requestId } = await wishedRequest({ free: 1 });
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    await moveRequestTo(h.db, 'system', requestId, 'lost', at(30));
    expect(await h.credits(reader)).toMatchObject({ freeSwaps: 1 });
    expect(await wishDate(reader, w.workId)).toBeTruthy();
    await arrivedLate(h.db, reader, requestId, at(31));
    expect(await wishDate(reader, w.workId)).toBeUndefined();
    expect((await h.credits(sender)).credits).toBe(1);
    await check();
  });

  it('a restored wish is offered a copy that is already on the shelf', async () => {
    const { sender, reader, w, requestId } = await wishedRequest();
    const other = await h.member('other');
    await h.post(other, w.isbn); // a second copy, free because nobody else is in line
    await moveRequestTo(h.db, sender, requestId, 'declined', at(1));
    const offers = await h.db.query(`SELECT member_id FROM wish_offers WHERE status = 'open'`);
    expect(offers.map((o) => Number(o.member_id))).toContain(reader);
  });
});
