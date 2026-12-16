// Books for Kids: pledges, school nominations, staff matching and the running total.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as kids from '../src/server/kids.js';

const NOW = new Date('2026-12-16T15:00:00Z');
const err = (code) => expect.objectContaining({ code });
let h, a, staff;
beforeEach(async () => {
  h = await freshDb();
  a = await h.member('a');
  staff = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
});

describe('Books for Kids', () => {
  it('nominate, approve, pledge, assign with mailing details, mail and arrive', async () => {
    const n = await kids.nominateSchool(h.db, a, { name: 'Sample Elementary', city: 'Macon', state: 'ga', why: 'Sample: the library lost its books in a flood.' }, NOW);
    expect(await kids.nominateSchool(h.db, a, { name: 'sample elementary', city: 'MACON', state: 'GA' }, NOW)).toEqual({ id: n.id, already: true });
    expect((await kids.kidsOverview(h.db)).schools).toEqual([]); // not listed until staff approve
    await kids.decideSchool(h.db, staff, n.id, { to: 'approved', note: 'Called the school', shipTo: 'Sample Elementary Library\nAttn: Sample Librarian\n1 Sample Lane\nMacon, GA 00000', ages: 'K-5' }, NOW);
    const o = await kids.kidsOverview(h.db);
    expect(o.schools).toEqual([expect.objectContaining({ name: 'Sample Elementary', ages: 'K-5', books: 0 })]);
    expect(JSON.stringify(o)).not.toContain('Sample Lane'); // mailing details stay private

    const p = await kids.pledgeBooks(h.db, a, { bookCount: 12, ages: 'Early readers', schoolId: n.id }, NOW);
    let mine = await kids.myPledges(h.db, a);
    expect(mine.pledges[0]).toMatchObject({ status: 'pledged', shipTo: null, school: 'Sample Elementary, Macon, GA' });
    await expect(kids.movePledge(h.db, a, p.id, 'mailed', NOW)).rejects.toEqual(err('bad_status'));

    await kids.assignPledge(h.db, staff, p.id, { schoolId: n.id }, NOW);
    mine = await kids.myPledges(h.db, a);
    expect(mine.pledges[0].shipTo).toContain('Attn: Sample Librarian');
    expect(await h.lastMail(a, 'kids_pledge_assigned')).toMatchObject({ books: 12, school: 'Sample Elementary' });

    await kids.movePledge(h.db, a, p.id, 'mailed', NOW);
    await kids.pledgeReceived(h.db, staff, p.id, {}, NOW);
    const t = (await kids.kidsOverview(h.db)).totals;
    expect(t).toEqual({ pledged: 12, mailed: 12, delivered: 12, givers: 1, schoolsHelped: 1 });
    expect(await h.lastMail(a, 'kids_pledge_received')).toMatchObject({ books: 12 });
    const [log] = await h.db.query(`SELECT count(*)::int AS n FROM staff_actions WHERE action LIKE 'kids_%'`);
    expect(log.n).toBe(3);
  });

  it('checks pledges and assignments', async () => {
    await expect(kids.pledgeBooks(h.db, a, { bookCount: 0 }, NOW)).rejects.toEqual(err('pledge_count'));
    await expect(kids.pledgeBooks(h.db, a, { bookCount: 500 }, NOW)).rejects.toEqual(err('pledge_count'));
    for (let i = 0; i < 3; i++) await kids.pledgeBooks(h.db, a, { bookCount: 5 }, NOW);
    await expect(kids.pledgeBooks(h.db, a, { bookCount: 5 }, NOW)).rejects.toEqual(err('too_many_pledges'));
    const [{ id }] = await h.db.query(`SELECT id FROM kids_pledges LIMIT 1`);
    await expect(kids.assignPledge(h.db, staff, Number(id), { shipTo: 'short' }, NOW)).rejects.toEqual(err('ship_to_needed'));
    await kids.assignPledge(h.db, staff, Number(id), { shipTo: 'Sample PBS hub\n1 Sample Way\nSampleton, GA 00000' }, NOW);
    await kids.movePledge(h.db, a, Number(id), 'canceled', NOW);
    expect((await kids.kidsOverview(h.db)).totals.pledged).toBe(10);
    await expect(kids.nominateSchool(h.db, a, { name: 'X', city: 'Y', state: 'Georgia' }, NOW)).rejects.toEqual(err('school_details'));
  });
});
