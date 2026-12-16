import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { removeSample, sampleReport, sampleRemoved } from '../src/server/sample-removal.js';

let h;
beforeEach(async () => { h = await freshDb(); });

describe('removing Sample data before the import', () => {
  it('clears every Sample row, keeps the forums, and switches the loader off', async () => {
    const a = await h.member('a', { credits: 3 });
    const { isbn } = await h.work();
    await h.post(a, isbn);
    const before = await sampleReport(h.db);
    expect(before).toMatchObject({ members: 1, nonSampleMembers: 0, alreadyRemoved: false });
    expect(before.tables.posted_copies).toBe(1);
    const forums = (await h.db.query(`SELECT count(*)::int AS n FROM forums`))[0].n;

    const out = await removeSample(h.db);
    expect(out.removed).toBe(true);
    for (const t of ['members', 'works', 'editions', 'posted_copies', 'ledger_entries', 'email_outbox']) {
      expect((await h.db.query(`SELECT count(*)::int AS n FROM ${t}`))[0].n).toBe(0);
    }
    expect((await h.db.query(`SELECT count(*)::int AS n FROM forums`))[0].n).toBe(forums);
    expect(await sampleRemoved(h.db)).toBe(true);
    expect(await removeSample(h.db)).toEqual({ removed: false, reason: 'already_removed' });
  });

  it('refuses when any member is not a Sample tester', async () => {
    await h.member('a');
    await h.db.query(`INSERT INTO members (email, first_name, last_name) VALUES ('someone@gmail.com', 'Not', 'Sample')`);
    expect(await removeSample(h.db)).toEqual({ removed: false, reason: 'real_members_present', count: 1 });
    expect((await h.db.query(`SELECT count(*)::int AS n FROM members`))[0].n).toBe(2);
  });
});
