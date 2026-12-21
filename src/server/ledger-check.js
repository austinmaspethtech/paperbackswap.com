// Nightly ledger check (launch list C21). Balances are always sums of ledger_entries (the
// member_balances view), so what can go wrong is an entry missing, doubled or of the wrong size.
// Each check below lists the requests or members that break a rule; staff get an email if any do.
import { num } from './db.js';
import { sendEmail } from './email.js';

const OPEN = `('requested', 'accepted', 'mailed')`;
const PAID = `('received', 'received_with_problem')`;

// Per request: what its credit entries add up to, by reason.
const PER_REQUEST = `
  SELECT r.id, r.status, r.credits_held,
         COALESCE(SUM(-l.amount) FILTER (WHERE l.reason = 'request_hold'), 0)   AS held,
         COALESCE(SUM(l.amount) FILTER (WHERE l.reason IN ('mailed_credit', 'auto_receive_undone')), 0)   AS paid, -- staff taking back an auto-received credit nets it out
         COALESCE(SUM(l.amount) FILTER (WHERE l.reason = 'instant_credit'), 0)  AS instant, -- paid when marked mailed, kept even if the book is lost
         COALESCE(SUM(l.amount) FILTER (WHERE l.reason IN ('request_return', 'late_arrival')), 0) AS returned, -- a late arrival takes the returned credit back
         count(*) FILTER (WHERE l.reason = 'request_hold') AS holds
  FROM requests r JOIN ledger_entries l ON l.request_id = r.id AND l.kind = 'credit'
  GROUP BY r.id`;

export const CHECKS = [
  {
    check: 'hold_wrong_size',
    about: 'A request’s held credits don’t match what it should cost',
    sql: `SELECT id FROM (${PER_REQUEST}) x WHERE holds > 0 AND held <> credits_held`,
  },
  {
    check: 'open_request_already_settled',
    about: 'A request still in progress has already paid the sender or returned the credit',
    sql: `SELECT id FROM (${PER_REQUEST}) x WHERE status IN ${OPEN} AND (paid <> 0 OR returned <> 0 OR instant NOT IN (0, credits_held) OR (instant <> 0 AND status <> 'mailed'))`,
  },
  {
    check: 'received_not_paid',
    about: 'A book marked received didn’t pay its sender exactly once',
    sql: `SELECT id FROM (${PER_REQUEST}) x WHERE holds > 0 AND status IN ${PAID} AND (paid + instant <> credits_held OR returned <> 0)`,
  },
  {
    check: 'closed_not_returned',
    about: 'A canceled, declined, expired or lost request didn’t give the credit back exactly once',
    sql: `SELECT id FROM (${PER_REQUEST}) x WHERE holds > 0 AND status NOT IN ${OPEN} AND status NOT IN ${PAID} AND (returned <> credits_held OR paid <> 0 OR instant NOT IN (0, credits_held) OR (instant <> 0 AND status <> 'lost'))`,
  },
  {
    check: 'negative_balance',
    about: 'A member has fewer than 0 credits, Free Swaps or PBS Money',
    sql: `SELECT member_id AS id FROM member_balances WHERE credits < 0 OR free_swaps < 0 OR money_cents < 0`,
  },
  {
    check: 'entry_doubled',
    about: 'The same request has the same kind of entry twice for one member',
    sql: `SELECT DISTINCT request_id AS id FROM ledger_entries
          WHERE request_id IS NOT NULL AND reason IN ('request_hold', 'mailed_credit', 'instant_credit', 'request_return', 'late_arrival', 'free_swap_used', 'swap_fee')
          GROUP BY request_id, member_id, kind, reason
          HAVING count(*) > 1 AND NOT (reason = 'mailed_credit' AND count(*) = 1 + (SELECT count(*) FROM ledger_entries u WHERE u.request_id = ledger_entries.request_id AND u.reason = 'auto_receive_undone'))`,
  },
];

/** Runs every check, saves the result, and emails staff when something is off. */
export async function ledgerCheck(db, now = new Date(), { notify = true } = {}) {
  const problems = [];
  for (const c of CHECKS) {
    const rows = await db.query(`SELECT id FROM (${c.sql}) z ORDER BY id LIMIT 1000`);
    if (rows.length) problems.push({ check: c.check, about: c.about, count: rows.length, examples: rows.slice(0, 10).map((r) => num(r.id)) });
  }
  const [t] = await db.query(`
    SELECT COALESCE(SUM(credits), 0) AS credits, COALESCE(SUM(money_cents), 0) AS money, COALESCE(SUM(free_swaps), 0) AS swaps,
           (SELECT COALESCE(SUM(credits_held), 0) FROM requests WHERE status IN ${OPEN}) AS held
    FROM member_balances`);
  const totals = { creditsTotal: num(t.credits), creditsHeld: num(t.held), moneyCents: num(t.money), freeSwaps: num(t.swaps) };
  const ok = problems.length === 0;
  await db.query(
    `INSERT INTO ledger_checks (ran_at, ok, problems, credits_total, credits_held, money_cents, free_swaps) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [now, ok, JSON.stringify(problems), totals.creditsTotal, totals.creditsHeld, totals.moneyCents, totals.freeSwaps]);
  if (!ok && notify) {
    const staff = await db.query(`SELECT id FROM members WHERE is_staff AND status = 'active'`);
    for (const s of staff) await sendEmail(db, { memberId: num(s.id), template: 'ledger_alert', data: { problems: problems.map((p) => ({ about: p.about, count: p.count, examples: p.examples })) } });
  }
  return { ok, problems, totals };
}

/** The latest result and the last 7 for the Staff Desk. */
export async function recentChecks(db) {
  const rows = await db.query(`SELECT ran_at, ok, problems, credits_total, credits_held, money_cents, free_swaps FROM ledger_checks ORDER BY ran_at DESC, id DESC LIMIT 7`);
  return rows.map((r) => ({
    ranAt: new Date(r.ran_at).toISOString(), ok: r.ok, problems: typeof r.problems === 'string' ? JSON.parse(r.problems) : r.problems,
    creditsTotal: num(r.credits_total), creditsHeld: num(r.credits_held), moneyCents: num(r.money_cents), freeSwaps: num(r.free_swaps),
  }));
}
