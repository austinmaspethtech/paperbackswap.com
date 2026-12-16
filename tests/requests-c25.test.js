import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { requestCopy, moveRequestTo, arrivedLate } from '../src/server/club.js';
import { myRequests } from '../src/server/member.js';
import { history } from '../src/server/account.js';
import { ledgerCheck } from '../src/server/ledger-check.js';
import { PROBLEMS } from '../src/data/troubleshoot.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-01T12:00:00Z');
const later = (days) => new Date(T0.getTime() + days * 864e5);

async function mailedSwap() {
  const sender = await h.member('sender'); const reader = await h.member('reader', { credits: 2 });
  const w = await h.work('Sample Slow Mail');
  const copy = await h.post(sender, w.isbn);
  const { requestId } = await requestCopy(h.db, reader, copy, T0, null, { note: '  Hello from a  Sample reader ' });
  await moveRequestTo(h.db, sender, requestId, 'accepted', later(1));
  await moveRequestTo(h.db, sender, requestId, 'mailed', later(2), { note: 'Sample: mailed Media Mail today' });
  return { sender, reader, requestId };
}

describe('requests (C25)', () => {
  it('carries a note each way', async () => {
    const { sender, reader } = await mailedSwap();
    expect((await myRequests(h.db, sender)).toSend[0].requesterNote).toBe('Hello from a Sample reader');
    expect((await myRequests(h.db, reader)).toMe[0].mailNote).toBe('Sample: mailed Media Mail today');
  });

  it('a lost book that turns up pays the sender, and the ledger still balances', async () => {
    const { sender, reader, requestId } = await mailedSwap();
    await moveRequestTo(h.db, 'system', requestId, 'lost', later(30));
    expect((await h.credits(reader)).credits).toBe(2);
    const hist = await history(h.db, reader, { now: later(40) });
    expect(hist.swaps[0]).toMatchObject({ status: 'lost', canMarkArrived: true });
    expect((await history(h.db, sender, { now: later(40) })).swaps[0].canMarkArrived).toBe(false);
    await expect(arrivedLate(h.db, sender, requestId, later(40))).rejects.toThrow();
    await arrivedLate(h.db, reader, requestId, later(40));
    expect((await h.credits(reader)).credits).toBe(1);
    expect((await h.credits(sender)).credits).toBe(1);
    expect(await h.lastMail(sender, 'book_received')).toMatchObject({ requestId });
    await expect(arrivedLate(h.db, reader, requestId, later(41))).rejects.toThrow('bad_status');
    expect((await ledgerCheck(h.db, later(41), { notify: false })).ok).toBe(true);
  });

  it('only after the sender said yes, within six months, and with a credit to give', async () => {
    const sender = await h.member('s2'); const reader = await h.member('r2', { credits: 1 });
    const w = await h.work('Sample Never Accepted');
    const copy = await h.post(sender, w.isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    await moveRequestTo(h.db, reader, requestId, 'canceled_by_requester', later(1));
    await expect(arrivedLate(h.db, reader, requestId, later(2))).rejects.toThrow('bad_status');

    const m = await mailedSwap();
    await moveRequestTo(h.db, 'system', m.requestId, 'lost', later(30));
    await expect(arrivedLate(h.db, m.reader, m.requestId, later(300))).rejects.toThrow('too_late');
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', -2, 'staff_adjustment')`, [m.reader]);
    await expect(arrivedLate(h.db, m.reader, m.requestId, later(40))).rejects.toThrow('not_enough_credits');
  });

  it('the troubleshooter covers the four problems from the launch list', () => {
    expect(PROBLEMS.map((p) => p.id)).toEqual(['never-arrived', 'canceled-after-mailing', 'two-copies', 'cant-mark-mailed', 'cant-mark-received']);
  });
});

describe('lost wished-for books (old Help page 313)', () => {
  it('go back on the Wish List in the old place', async () => {
    const { freshDb } = await import('./helpers/pgdb.js');
    const { requestCopy, moveRequestTo } = await import('../src/server/club.js');
    const h = await freshDb();
    const a = await h.member('a', { credits: 2 }); const s = await h.member('s');
    const { workId, isbn } = await h.work('Sample Lost Wish');
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, '2023-04-01')`, [a, workId]);
    const copy = await h.post(s, isbn);
    const { requestId } = await requestCopy(h.db, a, copy, new Date('2026-11-01T12:00:00Z'));
    expect((await h.db.query(`SELECT count(*)::int AS n FROM wishes WHERE member_id = $1`, [a]))[0].n).toBe(0);
    await moveRequestTo(h.db, s, requestId, 'accepted', new Date('2026-11-02T12:00:00Z'));
    await moveRequestTo(h.db, s, requestId, 'mailed', new Date('2026-11-03T12:00:00Z'));
    await moveRequestTo(h.db, 'system', requestId, 'lost', new Date('2026-12-01T12:00:00Z'));
    const [w] = await h.db.query(`SELECT added_at FROM wishes WHERE member_id = $1 AND work_id = $2`, [a, workId]);
    expect(new Date(w.added_at).toISOString().slice(0, 10)).toBe('2023-04-01');
  });
});
