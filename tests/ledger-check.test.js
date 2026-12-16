import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { ledgerCheck, recentChecks } from '../src/server/ledger-check.js';
import { requestCopy, moveRequestTo } from '../src/server/club.js';

const T0 = new Date('2026-12-10T12:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });

async function swap() {
  const rosa = await h.member('rosa', { credits: 3 });
  const sam = await h.member('sam');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [sam]);
  const { isbn } = await h.work();
  const copy = await h.post(sam, isbn);
  const r = await requestCopy(h.db, rosa, copy, T0);
  return { rosa, sam, requestId: Number(r.requestId ?? r.id) };
}

describe('nightly ledger check', () => {
  it('passes on normal swaps and records the totals', async () => {
    const { rosa, sam, requestId } = await swap();
    await moveRequestTo(h.db, sam, requestId, 'accepted', T0);
    await moveRequestTo(h.db, sam, requestId, 'mailed', T0);
    const mid = await ledgerCheck(h.db, T0);
    expect(mid.ok).toBe(true);
    expect(mid.totals.creditsHeld).toBe(1);
    await moveRequestTo(h.db, rosa, requestId, 'received', T0);
    const out = await ledgerCheck(h.db, T0);
    expect(out).toMatchObject({ ok: true, problems: [], totals: { creditsTotal: 3, creditsHeld: 0 } });
    expect(await h.lastMail(sam, 'ledger_alert')).toBeNull();
    expect((await recentChecks(h.db))[0]).toMatchObject({ ok: true, creditsTotal: 3 });
  });

  it('finds a doubled payout and a missing return, and emails staff', async () => {
    const { sam, requestId } = await swap();
    await moveRequestTo(h.db, sam, requestId, 'declined', T0);
    // Something went wrong: the return never got written, and a stray payout did.
    await h.db.query(`DELETE FROM ledger_entries WHERE request_id = $1 AND reason = 'request_return'`, [requestId]);
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, 'credit', 1, 'mailed_credit', $2)`, [sam, requestId]);
    const out = await ledgerCheck(h.db, T0);
    expect(out.ok).toBe(false);
    expect(out.problems.map((p) => p.check)).toContain('closed_not_returned');
    expect(out.problems[0].examples).toContain(requestId);
    const mail = await h.lastMail(sam, 'ledger_alert');
    expect(mail.problems.length).toBeGreaterThan(0);
  });

  it('flags a negative balance', async () => {
    const a = await h.member('a');
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'money_cents', -50, 'staff_adjustment')`, [a]);
    const out = await ledgerCheck(h.db, T0, { notify: false });
    expect(out.problems).toEqual([expect.objectContaining({ check: 'negative_balance', examples: [a] })]);
  });
});
