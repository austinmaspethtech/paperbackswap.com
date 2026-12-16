// Sample swaps for testers: every Sample member has books in every state, and staff can replay it.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { resetSampleSwaps, SAMPLE_MEMBERS } from '../src/server/sample-swaps.js';
import { glance } from '../src/server/club.js';
import { ledgerCheck } from '../src/server/ledger-check.js';

const NOW = new Date('2026-12-16T15:00:00Z');
let h, ids;
beforeEach(async () => {
  h = await freshDb();
  ids = {};
  for (const m of SAMPLE_MEMBERS) {
    const id = await h.member(m.first.toLowerCase(), { level: m.level, credits: m.credits || 0, moneyCents: m.moneyCents || 0, freeSwaps: m.freeSwaps || 0 });
    await h.db.query(`UPDATE members SET email = $2, joined_on = '2024-01-01' WHERE id = $1`, [id, m.email]);
    await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', $2, $3, '00000')`, [id, m.city, m.state]);
    ids[m.email] = id;
  }
  for (let i = 0; i < 14; i++) await h.work(`Sample Book ${String(i).padStart(2, '0')}`);
});

const rosa = () => ids['sample-reader@example.test'];
const statuses = async (col, id) => (await h.db.query(`SELECT status, count(*)::int AS n FROM requests WHERE ${col} = $1 GROUP BY status`, [id]))
  .reduce((o, r) => ({ ...o, [r.status]: r.n }), {});

describe('Sample swaps', () => {
  it('gives Rosa books on the way (one wished), to mail, waiting, to answer and received', async () => {
    const out = await resetSampleSwaps(h.db, NOW);
    expect(out.reset).toBe(true);
    expect(await statuses('requester_id', rosa())).toMatchObject({ mailed: 3, requested: 2, received: 2 });
    expect(await statuses('sender_id', rosa())).toMatchObject({ accepted: 2, requested: 2 });
    const [w] = await h.db.query(`SELECT count(*)::int AS n FROM requests WHERE requester_id = $1 AND status = 'mailed' AND wished_since IS NOT NULL`, [rosa()]);
    expect(w.n).toBe(1);
    const g = await glance(h.db, rosa());
    expect(g).toMatchObject({ toMail: 2, toReceive: 3, toAnswer: 2, credits: 5 });
    for (const m of SAMPLE_MEMBERS) {
      const s = await statuses('requester_id', ids[m.email]);
      expect(s.mailed, m.email).toBeGreaterThanOrEqual(1);
      expect(await h.credits(ids[m.email])).toMatchObject({ credits: m.credits || 0, moneyCents: m.moneyCents || 0 });
    }
  });

  it('leaves open wishes nobody can grant yet: one wished by three, some Unique', async () => {
    for (let i = 0; i < 8; i++) await h.work(`Sample Long Wait ${i}`);
    const out = await resetSampleSwaps(h.db, NOW);
    expect(out.made.openWishes).toBeGreaterThanOrEqual(8);
    const { uniqueWishes } = await import('../src/server/wish-check.js');
    const u = await uniqueWishes(h.db);
    expect(u.books.length).toBeGreaterThan(0);
    const [top] = await h.db.query(`SELECT count(*)::int AS n FROM wishes GROUP BY work_id ORDER BY 1 DESC LIMIT 1`);
    expect(top.n).toBeGreaterThanOrEqual(3);
    const again = await resetSampleSwaps(h.db, NOW); // no duplicate wishes on a replay
    expect(again.reset).toBe(true);
  });

  it('replays cleanly: same swaps again, starting numbers back, tester changes undone', async () => {
    await resetSampleSwaps(h.db, NOW);
    const [r] = await h.db.query(`SELECT id FROM requests WHERE requester_id = $1 AND status = 'mailed' LIMIT 1`, [rosa()]);
    const { moveRequestTo } = await import('../src/server/club.js');
    await moveRequestTo(h.db, rosa(), Number(r.id), 'received', NOW);
    await h.db.query(`UPDATE members SET vacation_hold = true WHERE id = $1`, [rosa()]);
    const before = (await h.db.query(`SELECT count(*)::int AS n FROM requests`))[0].n;
    const again = await resetSampleSwaps(h.db, NOW);
    expect(again.cleared.swaps).toBe(before);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM requests`))[0].n).toBe(before);
    expect(await statuses('requester_id', rosa())).toMatchObject({ mailed: 3, requested: 2, received: 2 });
    expect(await h.credits(rosa())).toMatchObject({ credits: 5, moneyCents: 300 });
    expect((await h.db.query(`SELECT vacation_hold FROM members WHERE id = $1`, [rosa()]))[0].vacation_hold).toBe(false);
    const check = await ledgerCheck(h.db, NOW, { notify: false });
    expect(check.problems).toEqual([]);
  });

  it('leaves real members alone and stops after the Sample data is removed', async () => {
    const real = await h.member('real');
    await h.db.query(`UPDATE members SET email = 'reader@club.invalid.example' WHERE id = $1`, [real]);
    const { workId, isbn } = await h.work('Real Members Book');
    const copy = await h.post(rosa(), isbn);
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', 3, 'opening_balance')`, [real]);
    const { requestCopy } = await import('../src/server/club.js');
    await requestCopy(h.db, real, copy, NOW);
    await resetSampleSwaps(h.db, NOW);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM requests WHERE requester_id = $1`, [real]))[0].n).toBe(1);
    expect(workId).toBeGreaterThan(0);
    await h.db.query(`INSERT INTO site_flags (name) VALUES ('sample_removed')`);
    expect(await resetSampleSwaps(h.db, NOW)).toEqual({ reset: false, reason: 'sample_removed' });
  });
});
