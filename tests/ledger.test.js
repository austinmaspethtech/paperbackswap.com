import { describe, it, expect } from 'vitest';
import { canMove, openRequest, moveRequest, overdue, balancesFrom, reconcile } from '../src/lib/ledger.js';

const pb = { format: 'Paperback' };
const cd = { format: 'Audio CD' };
const bal = (o) => ({ credits: 5, freeSwaps: 0, moneyCents: 0, ...o });

describe('opening a request', () => {
  it('holds 1 credit for a Standard member, no fee', () => {
    const r = openRequest({ requestId: 1, requesterId: 7, book: pb, membership: 'standard', balances: bal() });
    expect(r.entries).toEqual([{ memberId: 7, kind: 'credit', amount: -1, reason: 'request_hold', requestId: 1 }]);
  });
  it('holds 2 credits for an audio CD', () => {
    expect(openRequest({ requestId: 1, requesterId: 7, book: cd, membership: 'standard', balances: bal() }).credits).toBe(2);
  });
  it('uses a Free Swap before PBS Money', () => {
    const r = openRequest({ requestId: 1, requesterId: 7, book: pb, membership: 'limited', balances: bal({ freeSwaps: 1, moneyCents: 500 }) });
    expect(r.entries.map((e) => e.reason)).toEqual(['request_hold', 'free_swap_used']);
  });
  it('charges 99 cents to A la Carte', () => {
    const r = openRequest({ requestId: 1, requesterId: 7, book: pb, membership: 'alacarte', balances: bal({ moneyCents: 100 }) });
    expect(r.entries[1]).toMatchObject({ kind: 'money_cents', amount: -99, reason: 'swap_fee' });
  });
  it('refuses without credits or money', () => {
    expect(() => openRequest({ requestId: 1, requesterId: 7, book: cd, membership: 'standard', balances: bal({ credits: 1 }) })).toThrow('not_enough_credits');
    expect(() => openRequest({ requestId: 1, requesterId: 7, book: pb, membership: 'alacarte', balances: bal({ moneyCents: 50 }) })).toThrow('not_enough_money');
  });
});

describe('moving a request', () => {
  const req = { id: 1, requesterId: 7, senderId: 9, creditsHeld: 1 };
  it('allows only real transitions', () => {
    expect(canMove('requested', 'accepted')).toBe(true);
    expect(canMove('requested', 'received')).toBe(false);
    expect(canMove('received', 'lost')).toBe(false);
    expect(() => moveRequest({ ...req, status: 'received' }, 'lost')).toThrow();
  });
  it('pays the sender on receipt, including received with a problem', () => {
    expect(moveRequest({ ...req, status: 'mailed' }, 'received').entries).toEqual([{ memberId: 9, kind: 'credit', amount: 1, reason: 'mailed_credit', requestId: 1 }]);
    expect(moveRequest({ ...req, status: 'mailed' }, 'received_with_problem').entries[0].memberId).toBe(9);
  });
  it('returns the credit to the requester on cancel, expiry or loss', () => {
    for (const [from, to] of [['requested', 'declined'], ['requested', 'expired'], ['accepted', 'canceled_by_sender'], ['mailed', 'lost']]) {
      expect(moveRequest({ ...req, status: from }, to).entries).toEqual([{ memberId: 7, kind: 'credit', amount: 1, reason: 'request_return', requestId: 1 }]);
    }
  });
  it('writes nothing when a request is accepted or mailed', () => {
    expect(moveRequest({ ...req, status: 'requested' }, 'accepted').entries).toEqual([]);
    expect(moveRequest({ ...req, status: 'accepted' }, 'mailed').entries).toEqual([]);
  });
  it('credits always balance: hold plus outcome nets to zero for the club', () => {
    const open = openRequest({ requestId: 1, requesterId: 7, book: pb, membership: 'standard', balances: bal() }).entries;
    const done = moveRequest({ ...req, status: 'mailed' }, 'received').entries;
    expect([...open, ...done].reduce((t, e) => t + e.amount, 0)).toBe(0);
  });
});

describe('deadlines', () => {
  const at = (s) => new Date(s);
  it('expires an unanswered request after 4 days', () => {
    expect(overdue({ status: 'requested', requestedAt: '2026-12-01T10:00:00Z' }, at('2026-12-05T09:00:00Z'))).toBeNull();
    expect(overdue({ status: 'requested', requestedAt: '2026-12-01T10:00:00Z' }, at('2026-12-05T11:00:00Z'))).toBe('expired');
  });
  it('expires an accepted request 2 days after the mail-by date', () => {
    expect(overdue({ status: 'accepted', mailBy: '2026-12-10' }, at('2026-12-12T12:00:00Z'))).toBeNull();
    expect(overdue({ status: 'accepted', mailBy: '2026-12-10' }, at('2026-12-13T12:00:00Z'))).toBe('expired');
  });
  it('acts on day 26 (the mailed date is day one), or day 35 outside the lower 48', () => {
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T18:00:00Z' }, at('2026-11-25T23:59:00Z'))).toBeNull();
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T18:00:00Z' }, at('2026-11-26T00:00:00Z'))).toBe('lost');
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T18:00:00Z', outsideContiguous: true }, at('2026-12-04T23:59:00Z'))).toBeNull();
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T18:00:00Z', outsideContiguous: true }, at('2026-12-05T00:00:00Z'))).toBe('lost');
  });
  it('declares a book lost after 26 days, or 35 outside the lower 48', () => {
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T00:00:00Z' }, at('2026-11-28T00:00:00Z'))).toBe('lost');
    expect(overdue({ status: 'mailed', mailedAt: '2026-11-01T00:00:00Z', outsideContiguous: true }, at('2026-11-28T00:00:00Z'))).toBeNull();
  });
});

describe('migration reconciliation', () => {
  it('passes when opening entries match the old balances', () => {
    const entries = [{ kind: 'credit', amount: 12 }, { kind: 'money_cents', amount: 450 }];
    expect(reconcile({ credits: 12, freeSwaps: 0, moneyCents: 450 }, entries)).toEqual([]);
    expect(balancesFrom(entries)).toEqual({ credits: 12, freeSwaps: 0, moneyCents: 450 });
  });
  it('reports any cent that does not match', () => {
    expect(reconcile({ credits: 12, moneyCents: 451 }, [{ kind: 'credit', amount: 12 }, { kind: 'money_cents', amount: 450 }]))
      .toEqual([{ field: 'moneyCents', expected: 451, got: 450 }]);
  });
});
