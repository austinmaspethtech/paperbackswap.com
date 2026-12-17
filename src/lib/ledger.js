// Request lifecycle and ledger rules, as pure functions. The server wraps each call in one
// database transaction: it reads the request and balances, calls these, then writes the new
// status and the returned ledger entries together. See docs/architecture.md.
import { DEADLINES, PRICES, MEMBERSHIPS, creditsFor } from './rules.js';

const OPEN = new Set(['requested', 'accepted', 'mailed']);

const TRANSITIONS = {
  requested: ['accepted', 'declined', 'expired', 'canceled_by_requester'],
  accepted: ['mailed', 'canceled_by_sender', 'expired', 'canceled_by_requester'],
  mailed: ['received', 'received_with_problem', 'lost'],
};

export function canMove(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

const entry = (memberId, kind, amount, reason, requestId) => ({ memberId, kind, amount, reason, requestId });

/** Entries written when a member requests a book. Throws if they can't afford it. */
export function openRequest({ requestId, requesterId, book, membership, balances }) {
  const credits = creditsFor(book);
  if (balances.credits < credits) throw new Error('not_enough_credits');
  const out = [entry(requesterId, 'credit', -credits, 'request_hold', requestId)];
  if (membership !== 'standard') {
    if (balances.freeSwaps > 0) out.push(entry(requesterId, 'free_swap', -1, 'free_swap_used', requestId));
    else {
      const fee = Math.round(PRICES.swapFee * 100);
      if (balances.moneyCents < fee) throw new Error('not_enough_money');
      out.push(entry(requesterId, 'money_cents', -fee, 'swap_fee', requestId));
    }
  }
  return { status: 'requested', credits, entries: out };
}

/**
 * Entries written when a request moves to a new status.
 * The held credit goes to the sender on receipt (or with a problem); it returns to the
 * requester on any cancel, expiry or loss. The Swap Fee or Free Swap comes back too (Liese, Dec 17), written in club.js.
 */
export function moveRequest(req, to) {
  if (!canMove(req.status, to)) throw new Error(`bad_transition ${req.status}->${to}`);
  const entries = [];
  if (to === 'received' || to === 'received_with_problem') {
    entries.push(entry(req.senderId, 'credit', req.creditsHeld, 'mailed_credit', req.id));
  } else if (!OPEN.has(to)) {
    entries.push(entry(req.requesterId, 'credit', req.creditsHeld, 'request_return', req.id));
  }
  return { status: to, entries };
}

/** Which open requests have run out of time, and what they become. */
/** The system action date: the day the system decides a mailed book was lost (or marks it received for an inactive
 *  requester). The mailed date is day one, so for 26 days it is day 26 (Liese, Dec 17). Returns midnight UTC of that day. */
export function systemActionDate(mailedAt, limitDays) {
  const m = new Date(mailedAt);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate() + limitDays - 1));
}

export function overdue(req, now) {
  const days = (a, b) => (b - a) / 864e5;
  if (req.status === 'requested' && days(new Date(req.requestedAt), now) > DEADLINES.respondDays) return 'expired';
  if (req.status === 'accepted' && req.mailBy && days(new Date(req.mailBy + 'T23:59:59Z'), now) > DEADLINES.markMailedGraceDays) return 'expired';
  if (req.status === 'mailed') {
    const limit = req.outsideContiguous ? DEADLINES.lostAfterDaysOutside : DEADLINES.lostAfterDaysContiguous;
    if (now >= systemActionDate(req.mailedAt, limit)) return 'lost';
  }
  return null;
}

/** Sum ledger entries into balances. */
export function balancesFrom(entries) {
  const b = { credits: 0, freeSwaps: 0, moneyCents: 0 };
  for (const e of entries) {
    if (e.kind === 'credit') b.credits += e.amount;
    else if (e.kind === 'free_swap') b.freeSwaps += e.amount;
    else if (e.kind === 'money_cents') b.moneyCents += e.amount;
  }
  return b;
}

/** Migration check: opening entries must reproduce the old system's balances exactly. */
export function reconcile(oldBalances, entries) {
  const got = balancesFrom(entries);
  const diffs = [];
  for (const k of ['credits', 'freeSwaps', 'moneyCents']) if ((oldBalances[k] || 0) !== got[k]) diffs.push({ field: k, expected: oldBalances[k] || 0, got: got[k] });
  return diffs;
}

export { MEMBERSHIPS };
