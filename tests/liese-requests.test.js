// Liese's second email (Dec 17): the one-hour wait, no cancel once the address is open, inactive requesters, lost books.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { requestCopy, moveRequestTo, viewAddress, sweep, glance, addWish, assertSenderMaySee } from '../src/server/club.js';
import { myRequests, myShelf } from '../src/server/member.js';
import { sendMessage, wrapper } from '../src/server/messages.js';
import { queueDigests } from '../src/server/email.js';
import * as postage from '../src/server/postage.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-01T12:00:00Z');
const at = (days, hours = 0) => new Date(T0.getTime() + days * 864e5 + hours * 36e5);
const err = (code) => expect.objectContaining({ code });
const address = (id) => h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'OH', '45402')`, [id]);

async function swap(title = 'Sample Title') {
  const tag = title.replace(/\W/g, '').toLowerCase();
  const sender = await h.member('sender' + tag); const reader = await h.member('reader' + tag, { credits: 2 });
  await address(reader);
  const w = await h.work(title);
  const copy = await h.post(sender, w.isbn);
  const { requestId } = await requestCopy(h.db, reader, copy, T0);
  return { sender, reader, requestId, w, copy };
}

describe('a new request reaches the sender an hour later', () => {
  it('hides it for an hour, then shows it; the requester sees when', async () => {
    const { sender, reader } = await swap();
    expect((await myRequests(h.db, sender, at(0, 0.5))).toSend).toHaveLength(0);
    expect((await glance(h.db, sender, at(0, 0.5))).toAnswer).toBe(0);
    const mine = (await myRequests(h.db, reader, at(0, 0.5))).toMe[0];
    expect(mine.reachesSenderAt).toBeTruthy();
    expect((await myRequests(h.db, sender, at(0, 1.1))).toSend).toHaveLength(1);
    expect((await glance(h.db, sender, at(0, 1.1))).toAnswer).toBe(1);
    expect((await myRequests(h.db, reader, at(0, 1.1))).toMe[0].reachesSenderAt).toBeNull();
  });

  it('a personal message about the request skips the wait; the Daily Digest waits too', async () => {
    const { sender, reader, requestId } = await swap();
    await h.db.query(`UPDATE members SET digest_email = true WHERE id = $1`, [sender]);
    expect(await queueDigests(h.db, at(0, 0.5))).toBe(0);
    await sendMessage(h.db, reader, { requestId, subject: 'Hello', body: 'Thank you!' }, at(0, 0.5));
    expect((await myRequests(h.db, sender, at(0, 0.5))).toSend).toHaveLength(1);
    expect(await queueDigests(h.db, at(0, 0.6))).toBe(1);
  });
});

describe('the sender cannot answer during the hidden hour', () => {
  it('through the real route: 404 inside the hour, 200 after; the requester can cancel inside it', async () => {
    const { handle } = await import('../src/server/api.js');
    const { openSession, AUTH } = await import('../src/server/auth.js');
    const { sender, reader, requestId } = await swap();
    const tok = async (id) => (await openSession(h.db, id, at(0))).token;
    const post = async (token, now, to) => handle(new Request(`https://pbs.test/api/requests/${requestId}`, { method: 'POST', headers: { origin: 'https://pbs.test', 'content-type': 'application/json', cookie: `${AUTH.cookie}=${token}` }, body: JSON.stringify({ to }) }), { db: h.db, now });
    const st = await tok(sender);
    expect((await post(st, at(0, 0.5), 'accepted')).status).toBe(404);
    expect((await post(st, at(0, 1.1), 'accepted')).status).toBe(200);
  });

  it('refuses to open the address or print the Wrapper for a request the sender cannot see yet', async () => {
    const { sender, requestId } = await swap();
    await expect(viewAddress(h.db, sender, requestId, at(0, 0.5))).rejects.toEqual(err('not_found'));
    await expect(wrapper(h.db, sender, requestId, at(0, 0.5))).rejects.toEqual(err('not_found'));
  });

  it('refuses accept and decline until the hour is up; staff and the clock are the only way in', async () => {
    const { sender, requestId } = await swap();
    await expect(assertSenderMaySee(h.db, sender, requestId, at(0, 0.5))).rejects.toEqual(err('not_found'));
    await expect(assertSenderMaySee(h.db, sender, requestId, at(0, 1.1))).resolves.toBeUndefined();
  });
  it('does not show the request on the Bookshelf during the hour', async () => {
    const { sender } = await swap();
    expect((await myShelf(h.db, sender, at(0, 0.5)))[0].requested ?? false).toBeFalsy();
  });
});

describe('the requester cannot cancel once the sender has opened the address', () => {
  it('lets them cancel before, blocks after opening the address, and staff can still cancel', async () => {
    const { sender, reader, requestId } = await swap();
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    expect((await myRequests(h.db, reader, at(1))).toMe[0].canCancel).toBe(true);
    await viewAddress(h.db, sender, requestId, at(1));
    expect((await myRequests(h.db, reader, at(1))).toMe[0].canCancel).toBe(false);
    await expect(moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(1))).rejects.toEqual(err('address_printed'));
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(1), { staff: true });
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [requestId]))[0].status).toBe('canceled_by_requester');
  });

  it('buying Printable Postage counts as printing the address', async () => {
    const { sender, reader, requestId } = await swap();
    await address(sender);
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'money_cents', 2000, 'opening_balance')`, [sender]);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    const opts = { env: {}, now: at(1) };
    const q = await postage.quote(h.db, sender, requestId, 12, opts);
    await postage.buyLabel(h.db, sender, requestId, { ounces: 12, rateId: q.rates[0].rateId }, opts);
    await expect(moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(1))).rejects.toEqual(err('address_printed'));
  });

  it('only the sender can open the address, and only once the request is accepted', async () => {
    const { sender, reader, requestId } = await swap();
    await expect(viewAddress(h.db, reader, requestId, at(1))).rejects.toEqual(err('not_found'));
    await expect(viewAddress(h.db, sender, requestId, at(1))).rejects.toEqual(err('not_found')); // not answered yet
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    await expect(viewAddress(h.db, sender, requestId, at(1))).rejects.toEqual(err('bad_status'));
  });

  it('printing the Wrapper counts as opening the address, and cancel works until then', async () => {
    const { sender, reader, requestId } = await swap();
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    await wrapper(h.db, sender, requestId, at(1));
    await expect(moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', at(1))).rejects.toEqual(err('address_printed'));
    const b = await swap('Sample Other');
    await moveRequestTo(h.db, b.sender, b.requestId, 'accepted', at(1));
    await expect(moveRequestTo(h.db, b.reader, b.requestId, 'canceled_by_requester', at(1))).resolves.toBeTruthy();
  });
});

describe('a mailed book nobody marks received', () => {
  async function mailed() {
    const s = await swap();
    await moveRequestTo(h.db, s.sender, s.requestId, 'accepted', at(1));
    await moveRequestTo(h.db, s.sender, s.requestId, 'mailed', at(1));
    return s;
  }
  const seen = (id, d) => h.db.query(`UPDATE members SET last_seen_at = $2 WHERE id = $1`, [id, d]);

  it('is declared lost with no credit when the requester is active', async () => {
    const s = await mailed();
    await seen(s.reader, at(26));
    await sweep(h.db, at(28));
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [s.requestId]))[0].status).toBe('lost');
    expect((await h.credits(s.sender)).credits).toBe(0); // no credit for a book that never arrived
  });

  it('does not send reminders to an active requester', async () => {
    const s = await mailed();
    await seen(s.reader, at(20));
    expect((await sweep(h.db, at(1 + 20))).loginReminders ?? 0).toBe(0);
    expect((await sweep(h.db, at(1 + 24.5))).loginReminders ?? 0).toBe(0);
  });

  it('does not mark it received when the first reminder only just went out (a requester away about two weeks)', async () => {
    const s = await mailed();
    await seen(s.reader, at(1 + 25.95 - 14)); // crosses 14 days unseen just before the decision day
    expect((await sweep(h.db, at(1 + 25.95))).loginReminders).toBe(1);
    await sweep(h.db, at(1 + 26.05));
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [s.requestId]))[0].status).toBe('lost');
  });

  it('credits the sender when a requester goes inactive about 3 days before the decision and gets two reminders', async () => {
    const s = await mailed();
    await seen(s.reader, at(1 + 23 - 14)); // unseen 14 days at day 23, 3 days before the decision day
    let reminders = 0;
    for (let t = 23; t <= 26.5; t += 0.25) reminders += (await sweep(h.db, at(1 + t))).loginReminders ?? 0;
    expect(reminders).toBe(2);
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [s.requestId]))[0].status).toBe('received');
    expect((await h.credits(s.sender)).credits).toBe(1);
  });

  it('sends login reminders to an inactive requester, then marks it received for them', async () => {
    const s = await mailed();
    await seen(s.reader, at(-30));
    expect((await sweep(h.db, at(1 + 18))).loginReminders ?? 0).toBe(0); // not near the decision day yet
    expect((await sweep(h.db, at(1 + 19.5))).loginReminders).toBe(1); // 6.5 days left
    expect((await sweep(h.db, at(1 + 20))).loginReminders ?? 0).toBe(0); // not twice the same day
    expect((await sweep(h.db, at(1 + 24.5))).loginReminders).toBe(1); // under 2 days left
    expect(await h.lastMail(s.reader, 'login_reminder')).toEqual({ requestId: s.requestId });
    const r = await sweep(h.db, at(1 + 27));
    expect(r.receivedBySystem).toBe(1);
    const [row] = await h.db.query(`SELECT status, received_by_system FROM requests WHERE id = $1`, [s.requestId]);
    expect(row).toEqual({ status: 'received', received_by_system: true });
    expect((await h.credits(s.sender)).credits).toBe(1); // the sender is credited
  });

  it('is lost if the requester logs in after the reminders but never marks it', async () => {
    const s = await mailed();
    await seen(s.reader, at(-30));
    await sweep(h.db, at(1 + 19.5));
    await seen(s.reader, at(1 + 22));
    await sweep(h.db, at(1 + 27.5));
    expect((await h.db.query(`SELECT status FROM requests WHERE id = $1`, [s.requestId]))[0].status).toBe('lost');
  });
});

describe('a lost book that was on the Wish List', () => {
  async function lostWished(otherCopy) {
    const sender = await h.member('sender'); const reader = await h.member('reader', { credits: 2 });
    await address(reader);
    const w = await h.work('Sample Lost');
    await addWish(h.db, reader, w.workId, T0);
    const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await h.db.query(`UPDATE requests SET wished_since = $2 WHERE id = $1`, [requestId, T0]);
    if (otherCopy) await h.post(await h.member('other'), w.isbn);
    await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
    await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
    await moveRequestTo(h.db, 'system', requestId, 'lost', at(30));
    return { reader, workId: w.workId };
  }
  it('goes on the Reminder List when other copies are available', async () => {
    const { reader, workId } = await lostWished(true);
    expect(await h.db.query(`SELECT 1 FROM member_lists WHERE member_id = $1 AND work_id = $2 AND list = 'reminder'`, [reader, workId])).toHaveLength(1);
    expect(await h.db.query(`SELECT 1 FROM wishes WHERE member_id = $1 AND work_id = $2`, [reader, workId])).toHaveLength(0);
  });
  it('goes back on the Wish List, in its old place, when none are available', async () => {
    const { reader, workId } = await lostWished(false);
    expect(await h.db.query(`SELECT 1 FROM wishes WHERE member_id = $1 AND work_id = $2`, [reader, workId])).toHaveLength(1);
  });
});
