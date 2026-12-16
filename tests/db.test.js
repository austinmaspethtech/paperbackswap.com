// Runs only when DATABASE_URL is set (the GitHub Actions "database" job). Everything happens inside a
// transaction that is rolled back, so the database is left exactly as it was.
import { describe, it, expect } from 'vitest';
import pg from 'pg';
import { openRequest, moveRequest } from '../src/lib/ledger.js';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('database schema', () => {
  it('stores a full swap in the ledger and the balances add up', async () => {
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
      await c.query('BEGIN');
      const ins = async (sql, v) => (await c.query(sql, v)).rows[0];
      const alice = await ins(`INSERT INTO members (email, first_name, last_name) VALUES ('sample-a@example.test', 'Sample', 'A') RETURNING id`);
      const bob = await ins(`INSERT INTO members (email, first_name, last_name) VALUES ('sample-b@example.test', 'Sample', 'B') RETURNING id`);
      const work = await ins(`INSERT INTO works (title, author) VALUES ('Sample Book', 'Sample Author') RETURNING id`);
      await c.query(`INSERT INTO editions (isbn, work_id, format) VALUES ('9780141439518', $1, 'paperback')`, [work.id]);
      const copy = await ins(`INSERT INTO posted_copies (member_id, isbn) VALUES ($1, '9780141439518') RETURNING id`, [bob.id]);
      await c.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', 3, 'opening_balance')`, [alice.id]);
      const req = await ins(`INSERT INTO requests (copy_id, requester_id, sender_id, credits_held) VALUES ($1, $2, $3, 1) RETURNING id`, [copy.id, alice.id, bob.id]);

      const open = openRequest({ requestId: req.id, requesterId: alice.id, book: { format: 'Paperback' }, membership: 'standard', balances: { credits: 3, freeSwaps: 0, moneyCents: 0 } });
      const done = moveRequest({ id: req.id, requesterId: alice.id, senderId: bob.id, creditsHeld: 1, status: 'mailed' }, 'received');
      for (const e of [...open.entries, ...done.entries]) {
        await c.query('INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id) VALUES ($1, $2, $3, $4, $5)', [e.memberId, e.kind, e.amount, e.reason, e.requestId]);
      }
      const bal = Object.fromEntries((await c.query('SELECT member_id, credits FROM member_balances WHERE member_id = ANY($1)', [[alice.id, bob.id]])).rows.map((r) => [String(r.member_id), Number(r.credits)]));
      expect(bal[String(alice.id)]).toBe(2);
      expect(bal[String(bob.id)]).toBe(1);

      // A second open request for the same copy is refused.
      await c.query('SAVEPOINT dup');
      await expect(c.query(`INSERT INTO requests (copy_id, requester_id, sender_id, credits_held) VALUES ($1, $2, $3, 1)`, [copy.id, alice.id, bob.id])).rejects.toThrow();
      await c.query('ROLLBACK TO SAVEPOINT dup');
    } finally {
      await c.query('ROLLBACK');
      await c.end();
    }
  });
});
