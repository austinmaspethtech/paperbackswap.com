// Dec 18: Directed Delivery, Instant Credit, adding books in the first hour, and "the requester asked me to cancel".
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { rankSenders, zipGap, sendingRecord } from '../src/lib/rules.js';
import { orderByIsbn, requestCopy, moveRequestTo, addToRequest, addableCopies, senderCancelAtAsk, arrivedLate } from '../src/server/club.js';
import { myRequests } from '../src/server/member.js';
import { voidLabel } from '../src/server/postage.js';
import { sendMessage } from '../src/server/messages.js';
import { ledgerCheck } from '../src/server/ledger-check.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-01T12:00:00Z');
const at = (days, hours = 0) => new Date(T0.getTime() + days * 864e5 + hours * 36e5);
const err = (code) => expect.objectContaining({ code });
const address = (id, zip = '45402', state = 'OH') => h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', $2, $3)`, [id, state, zip]);
const label = (requestId, sender, status = 'bought') => h.db.query(`INSERT INTO postage_labels (request_id, member_id, service, ounces, postage_cents, fee_cents, provider, tracking, status) VALUES ($1, $2, 'media_mail', 8, 400, 55, 'stand-in', $3, $4)`, [requestId, sender, 'T' + requestId, status]);
/** Give a sender a history of finished sends: `good` received, the rest lost. */
async function history(sender, good, lost = 0) {
  const reader = await h.member('hist' + sender + good + lost);
  const w = await h.work('History ' + sender + good + lost);
  for (let i = 0; i < good + lost; i++) {
    const c = await h.post(sender, w.isbn);
    await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, requested_at, accepted_at, closed_at) VALUES ($1, $2, $3, $4, 1, '2026-01-01', '2026-01-01T10:00:00Z', '2026-01-20')`, [c, reader, sender, i < good ? 'received' : 'lost']);
    await h.db.query(`UPDATE posted_copies SET removed_at = now() WHERE id = $1`, [c]);
  }
}

describe('rules: ranking', () => {
  it('measures ZIP gaps and treats missing ZIPs as far', () => {
    expect(zipGap('45402', '45499')).toBe(0);
    expect(zipGap('45402', '10001')).toBe(354);
    expect(zipGap('45402', null)).toBe(999);
  });
  it('puts nearer, quicker, better senders first and poor records last', () => {
    const c = (id, zip, answerHours, sends, good) => ({ id, postedAt: '2026-01-01', zip, answerHours, sends, good });
    const order = rankSenders([c(1, '10001', 2, 20, 20), c(2, '45410', 60, 20, 18), c(3, '45420', 10, 10, 4), c(4, '45411', 10, 20, 20), c(5, '45412', 30, 0, 0)], '45402').map((x) => x.id);
    expect(order).toEqual([4, 5, 2, 1, 3]); // 4 near and quick; 5 near, 30h, no record yet; 2 near but slow; 1 far; 3 near but a poor record, last
  });
  it('a record is good at 10 sends and 95 percent', () => {
    expect(sendingRecord({ sends: 10, good: 10 }).goodRecord).toBe(true);
    expect(sendingRecord({ sends: 9, good: 9 }).goodRecord).toBe(false);
    expect(sendingRecord({ sends: 20, good: 18 }).goodRecord).toBe(false);
  });
});

describe('Directed Delivery', () => {
  async function shelves() {
    const reader = await h.member('reader', { credits: 3, level: 'standard' }); await address(reader, '45402');
    const far = await h.member('far'); await address(far, '90001', 'CA');
    const near = await h.member('near'); await address(near, '45410');
    const w = await h.work('Directed Book');
    const farCopy = await h.post(far, w.isbn, at(-5)); // posted first
    const nearCopy = await h.post(near, w.isbn, at(-1));
    return { reader, far, near, w, farCopy, nearCopy };
  }
  it('sends a Standard member’s request to the nearest sender, not the first posted', async () => {
    const { reader, near, w, nearCopy } = await shelves();
    const out = await orderByIsbn(h.db, reader, w.isbn, T0);
    expect(out.directed).toBe(true);
    const [r] = await h.db.query(`SELECT sender_id, copy_id FROM requests WHERE id = $1`, [out.requestId]);
    expect(Number(r.sender_id)).toBe(near);
    expect(Number(r.copy_id)).toBe(nearCopy);
  });
  it('a nearer sender with a poor record loses to a farther one with a clean record', async () => {
    const { reader, near, far, w } = await shelves();
    await history(near, 2, 4); // near is poor now
    const out = await orderByIsbn(h.db, reader, w.isbn, T0);
    const [r] = await h.db.query(`SELECT sender_id FROM requests WHERE id = $1`, [out.requestId]);
    expect(Number(r.sender_id)).not.toBe(near);
    expect(Number(r.sender_id)).toBe(far);
  });
  it('quicker answers win between two equally near senders', async () => {
    const reader = await h.member('reader2', { credits: 3, level: 'limited', freeSwaps: 3 }); await address(reader, '45402');
    const slow = await h.member('slow'); await address(slow, '45410');
    const quick = await h.member('quick'); await address(quick, '45411');
    const w = await h.work('Quick Book');
    await h.post(slow, w.isbn, at(-5)); await h.post(quick, w.isbn, at(-1));
    const other = await h.member('other'); const ow = await h.work('Other');
    for (const [s, hours] of [[slow, 60], [quick, 3]]) {
      const c = await h.post(s, ow.isbn);
      await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, requested_at, accepted_at) VALUES ($1, $2, $3, 'received', 1, '2026-01-01T00:00:00Z', ('2026-01-01T00:00:00Z'::timestamptz + make_interval(hours => $4)))`, [c, other, s, hours]);
    }
    const out = await orderByIsbn(h.db, reader, w.isbn, T0);
    const [r] = await h.db.query(`SELECT sender_id FROM requests WHERE id = $1`, [out.requestId]);
    expect(Number(r.sender_id)).toBe(quick);
  });
  it('A la Carte members, and directed:false, get the copy posted first', async () => {
    const { reader, far, w } = await shelves();
    const carte = await h.member('carte', { credits: 2, level: 'alacarte', moneyCents: 200 }); await address(carte, '45402');
    const a = await orderByIsbn(h.db, carte, w.isbn, T0);
    expect(a.directed).toBe(false);
    expect(Number((await h.db.query(`SELECT sender_id FROM requests WHERE id = $1`, [a.requestId]))[0].sender_id)).toBe(far);
    expect((await orderByIsbn(h.db, reader, w.isbn, T0, { directed: false })).directed).toBe(false);
  });
});

describe('Instant Credit', () => {
  async function mailed({ postage = true, good = 10, lost = 0, on = true } = {}) {
    const sender = await h.member('isender'); const reader = await h.member('ireader', { credits: 2 }); await address(reader);
    await history(sender, good, lost);
    if (!on) await h.db.query(`UPDATE members SET instant_credit_on = false WHERE id = $1`, [sender]);
    const w = await h.work('Instant Book'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(0, 2));
    if (postage) await label(requestId, sender);
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    return { sender, reader, requestId };
  }
  it('credits the sender on mailing when postage was printed and the record is good', async () => {
    const { sender, requestId } = await mailed();
    expect((await h.credits(sender)).credits).toBe(1);
    expect((await myRequests(h.db, sender, at(1))).toSend[0].instantCredit).toBe(true);
    // Arrival pays nothing more.
    await moveRequestTo(h.db, (await h.db.query(`SELECT requester_id FROM requests WHERE id = $1`, [requestId]))[0].requester_id.toString() * 1, requestId, 'received', at(5));
    expect((await h.credits(sender)).credits).toBe(1);
  });
  it('keeps the credit when the book is later lost; the requester still gets theirs back', async () => {
    const { sender, reader, requestId } = await mailed();
    await moveRequestTo(h.db, 'system', requestId, 'lost', at(40));
    expect((await h.credits(sender)).credits).toBe(1);
    expect((await h.credits(reader)).credits).toBe(2);
    // If it turns up late, the sender is not paid a second time.
    await arrivedLate(h.db, reader, requestId, at(50));
    expect((await h.credits(sender)).credits).toBe(1);
    expect((await h.credits(reader)).credits).toBe(1);
    expect((await ledgerCheck(h.db, at(51), { notify: false })).problems ?? []).toEqual([]);
  });
  it('does nothing without printed postage, with a weak record, or with the feature off', async () => {
    expect((await h.credits((await mailed({ postage: false })).sender)).credits).toBe(0);
    h = await freshDb();
    expect((await h.credits((await mailed({ good: 5 })).sender)).credits).toBe(0);
    h = await freshDb();
    expect((await h.credits((await mailed({ good: 8, lost: 2 })).sender)).credits).toBe(0);
    h = await freshDb();
    expect((await h.credits((await mailed({ on: false })).sender)).credits).toBe(0);
  }, 30000); // slow: many swaps in a row; the 5s default timed out on CI
  it('a normal book still pays on arrival, once', async () => {
    const { sender, requestId } = await mailed({ postage: false });
    await moveRequestTo(h.db, Number((await h.db.query(`SELECT requester_id FROM requests WHERE id = $1`, [requestId]))[0].requester_id), requestId, 'received', at(5));
    expect((await h.credits(sender)).credits).toBe(1);
  });
});

describe('adding books to a request in the first hour', () => {
  async function two() {
    const sender = await h.member('bsender'); const reader = await h.member('breader', { credits: 3 }); await address(reader);
    const a = await h.work('First Book'); const b = await h.work('Second Book');
    const ca = await h.post(sender, a.isbn); const cb = await h.post(sender, b.isbn);
    const { requestId } = await requestCopy(h.db, reader, ca, T0);
    return { sender, reader, requestId, cb, b };
  }
  it('lists the sender’s other free books and adds one to the same hour; the sender sees them together', async () => {
    const { sender, reader, requestId, cb } = await two();
    const open = await addableCopies(h.db, reader, requestId, at(0, 0.5));
    expect(open.open).toBe(true);
    expect(open.copies.map((c) => c.id)).toEqual([cb]);
    const added = await addToRequest(h.db, reader, requestId, cb, at(0, 0.5));
    expect(added.bundleId).toBe(requestId);
    expect((await h.credits(reader)).credits).toBe(1);
    const mine = await h.db.query(`SELECT sender_sees_at FROM requests ORDER BY id`);
    expect(new Date(mine[1].sender_sees_at).getTime()).toBe(new Date(mine[0].sender_sees_at).getTime());
    expect((await myRequests(h.db, sender, at(0, 0.5))).toSend).toHaveLength(0);
    const seen = (await myRequests(h.db, sender, at(0, 1.1))).toSend;
    expect(seen).toHaveLength(2);
    expect(new Set(seen.map((x) => x.bundleId)).size).toBe(1);
  });
  it('closes after the first hour, and refuses another member’s book or a book already requested', async () => {
    const { reader, requestId, cb } = await two();
    await expect(addToRequest(h.db, reader, requestId, cb, at(0, 1.1))).rejects.toEqual(err('too_late_to_add'));
    expect((await addableCopies(h.db, reader, requestId, at(0, 1.1))).open).toBe(false);
    const other = await h.member('bother'); const w = await h.work('Elsewhere'); const co = await h.post(other, w.isbn);
    await expect(addToRequest(h.db, reader, requestId, co, at(0, 0.5))).rejects.toEqual(err('other_sender'));
  });
  it('only the requester can add, and not the same book twice', async () => {
    const { sender, reader, requestId, cb, b } = await two();
    const stranger = await h.member('bstranger', { credits: 1 });
    await expect(addToRequest(h.db, stranger, requestId, cb, at(0, 0.5))).rejects.toEqual(err('not_found'));
    await addToRequest(h.db, reader, requestId, cb, at(0, 0.5));
    const sender2 = await h.member('bsender2'); const c2 = await h.post(sender2, b.isbn);
    await expect(addToRequest(h.db, reader, requestId, c2, at(0, 0.6))).rejects.toEqual(err('other_sender'));
  });
});

describe('"the requester asked me to cancel"', () => {
  async function accepted(withLabel = false) {
    const sender = await h.member('csender'); const reader = await h.member('creader', { credits: 1, freeSwaps: 0 }); await address(reader);
    const w = await h.work('Cancel Book'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(0, 2));
    if (withLabel) { await label(requestId, sender); await h.db.query(`UPDATE requests SET address_viewed_at = $2 WHERE id = $1`, [requestId, at(0, 3)]); }
    return { sender, reader, requestId, copy };
  }
  it('cancels even after the address was opened, keeps the book on the shelf, returns the credit', async () => {
    const { sender, reader, requestId, copy } = await accepted();
    await h.db.query(`UPDATE requests SET address_viewed_at = $2 WHERE id = $1`, [requestId, at(0, 3)]);
    const out = await senderCancelAtAsk(h.db, sender, requestId, at(1));
    expect(out.printedPostage).toBe(false);
    const [r] = await h.db.query(`SELECT status, canceled_at_requester_ask FROM requests WHERE id = $1`, [requestId]);
    expect(r.status).toBe('canceled_by_requester');
    expect(r.canceled_at_requester_ask).toBe(true);
    expect((await h.db.query(`SELECT removed_at FROM posted_copies WHERE id = $1`, [copy]))[0].removed_at).toBeNull();
    expect((await h.credits(reader)).credits).toBe(1);
  });
  it('warns a sender who printed postage that the team handles the refund', async () => {
    const { sender, requestId } = await accepted(true);
    expect((await senderCancelAtAsk(h.db, sender, requestId, at(1))).printedPostage).toBe(true);
    expect((await myRequests(h.db, sender, at(0, 3))).toSend.length).toBe(0);
  });
  it('is only for the sender, and not once the book is mailed or during the hidden hour', async () => {
    const { sender, reader, requestId } = await accepted();
    await expect(senderCancelAtAsk(h.db, reader, requestId, at(1))).rejects.toEqual(err('not_yours'));
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    await expect(senderCancelAtAsk(h.db, sender, requestId, at(2))).rejects.toEqual(err('bad_status'));
    const s2 = await h.member('csender2'); const r2 = await h.member('creader2', { credits: 1 }); const w = await h.work('Hidden'); const c = await h.post(s2, w.isbn);
    const { requestId: hid } = await requestCopy(h.db, r2, c, T0);
    await expect(senderCancelAtAsk(h.db, s2, hid, at(0, 0.5))).rejects.toEqual(err('not_found'));
  });
  it('the ordinary requester cancel is still blocked once the address is open', async () => {
    const { reader, requestId } = await accepted();
    await h.db.query(`UPDATE requests SET address_viewed_at = $2 WHERE id = $1`, [requestId, at(0, 3)]);
    await expect(moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(1))).rejects.toEqual(err('address_printed'));
  });
});

describe('review fixes', () => {
  it('a label that earned an Instant Credit cannot be voided for the postage money', async () => {
    const sender = await h.member('vsender', { moneyCents: 2000 }); const reader = await h.member('vreader', { credits: 2 }); await address(reader);
    await history(sender, 10);
    const w = await h.work('Void Book'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(0, 2));
    await label(requestId, sender);
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    const [l] = await h.db.query(`SELECT id FROM postage_labels WHERE request_id = $1`, [requestId]);
    await expect(voidLabel(h.db, sender, Number(l.id), { now: at(1) })).rejects.toEqual(err('label_locked'));
  });
  it('after "asked me to cancel", the requester is emailed and the sender is not; the label stays locked', async () => {
    const sender = await h.member('esender', { moneyCents: 2000 }); const reader = await h.member('ereader', { credits: 1 }); await address(reader);
    const w = await h.work('Email Book'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(0, 2));
    await label(requestId, sender);
    await senderCancelAtAsk(h.db, sender, requestId, at(1));
    expect((await h.lastMail(reader, 'request_canceled')).why).toBe('requester_asked');
    expect(await h.lastMail(sender, 'request_withdrawn')).toBeNull();
    const [l] = await h.db.query(`SELECT id FROM postage_labels WHERE request_id = $1`, [requestId]);
    await expect(voidLabel(h.db, sender, Number(l.id), { now: at(1) })).rejects.toEqual(err('label_locked'));
  });
  it('a personal message about one request of a bundle shows the whole bundle to the sender', async () => {
    const sender = await h.member('msender'); const reader = await h.member('mreader', { credits: 3 }); await address(reader);
    const a = await h.work('Bundle A'); const b = await h.work('Bundle B');
    const ca = await h.post(sender, a.isbn); const cb = await h.post(sender, b.isbn);
    const { requestId } = await requestCopy(h.db, reader, ca, T0);
    const second = await addToRequest(h.db, reader, requestId, cb, at(0, 0.2));
    await sendMessage(h.db, reader, { requestId: second.requestId, subject: 'Hi', body: 'Hello' }, at(0, 0.5));
    expect((await myRequests(h.db, sender, at(0, 0.6))).toSend).toHaveLength(2);
  });
  it('the nightly check flags an Instant Credit on a request that is not mailed or lost', async () => {
    const sender = await h.member('lsender'); const reader = await h.member('lreader', { credits: 1 }); await address(reader);
    const w = await h.work('Ledger Book'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, 'credit', 1, 'instant_credit', $2)`, [sender, requestId]);
    const out = await ledgerCheck(h.db, at(1), { notify: false });
    expect(JSON.stringify(out)).toContain('open_request_already_settled');
  });
  it('flags an Instant Credit on a canceled request', async () => {
    const sender = await h.member('xsender'); const reader = await h.member('xreader', { credits: 1 }); await address(reader);
    const w = await h.work('Canceled Instant'); const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(0, 0.5));
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, 'credit', 1, 'instant_credit', $2)`, [sender, requestId]);
    expect(JSON.stringify(await ledgerCheck(h.db, at(1), { notify: false }))).toContain('closed_not_returned');
  });
});
