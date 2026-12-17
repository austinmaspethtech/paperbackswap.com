// Books for Schools: nominate, vet, give credits and PBS Money, goal, purchase, delivery, apples.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as kids from '../src/server/kids.js';
import * as fr from '../src/server/friends.js';
import { balances } from '../src/server/club.js';

const NOW = new Date('2026-12-16T15:00:00Z');
const err = (code) => expect.objectContaining({ code });
let h, a, staff, school;
beforeEach(async () => {
  h = await freshDb();
  a = await h.member('a', { credits: 10, moneyCents: 5000 });
  staff = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
  const n = await kids.nominateSchool(h.db, a, { name: 'Sample Elementary', city: 'Macon', state: 'ga', why: 'Sample: the library lost its books.' }, NOW);
  school = n.id;
});

describe('Books for Schools', () => {
  it('lists a school only after staff approve it, and keeps delivery details private', async () => {
    expect(await kids.nominateSchool(h.db, a, { name: 'sample elementary', city: 'MACON', state: 'GA' }, NOW)).toEqual({ id: school, already: true });
    expect((await kids.kidsOverview(h.db)).schools).toEqual([]);
    await kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'Called the school', shipTo: 'Sample Elementary\n1 Sample Lane\nMacon, GA 00000', ages: 'K-5', targetDollars: 25 }, NOW);
    const o = await kids.kidsOverview(h.db);
    expect(o.schools).toEqual([expect.objectContaining({ name: 'Sample Elementary', targetCents: 2500, raisedCents: 0, stage: 'collecting' })]);
    expect(JSON.stringify(o)).not.toContain('Sample Lane');
    await expect(kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'x y z', targetDollars: 1 }, NOW)).rejects.toEqual(err('bad_target'));
  });

  it('gives credits and money, reaches the goal, then bought and delivered', async () => {
    await expect(kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, NOW)).rejects.toEqual(err('school_not_open')); // not vetted yet
    await kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'Vetted', targetDollars: 20 }, NOW);
    await expect(kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 0 }, NOW)).rejects.toEqual(err('bad_amount'));
    await expect(kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 11 }, NOW)).rejects.toEqual(err('not_enough_to_give'));

    const g = await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 2 }, NOW);
    expect(g.valueCents).toBe(1000);
    expect((await balances(h.db, a)).credits).toBe(8);
    await expect(kids.schoolStage(h.db, staff, school, 'bought', 'Ordered', NOW)).rejects.toEqual(err('bad_status')); // goal not reached
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'money_cents', amount: 1000 }, NOW);
    expect((await balances(h.db, a)).moneyCents).toBe(4000);
    expect((await kids.kidsQueue(h.db)).schools[0]).toMatchObject({ raisedCents: 2000, stage: 'funded' });

    await expect(kids.schoolStage(h.db, staff, school, 'delivered', 'Arrived', NOW)).rejects.toEqual(err('bad_status'));
    await kids.schoolStage(h.db, staff, school, 'bought', 'Ordered 20 books', NOW);
    await expect(kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, NOW)).rejects.toEqual(err('school_not_open'));
    await kids.schoolStage(h.db, staff, school, 'delivered', 'Arrived', NOW);
    expect(await h.lastMail(a, 'kids_books_delivered')).toMatchObject({ school: 'Sample Elementary' });
    expect((await kids.kidsOverview(h.db)).totals).toMatchObject({ raisedCents: 2000, givers: 1, schoolsDelivered: 1 });
    const [log] = await h.db.query(`SELECT count(*)::int AS n FROM staff_actions WHERE action LIKE 'kids_%'`);
    expect(log.n).toBe(3);
  });

  it('gives one apple for each calendar year of giving, shown on the member page', async () => {
    await kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'Vetted', targetDollars: 500 }, NOW);
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, new Date('2025-03-01T00:00:00Z'));
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, new Date('2025-09-01T00:00:00Z'));
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, NOW);
    expect(await kids.apples(h.db, a)).toEqual([2025, 2026]);
    expect((await kids.myGiving(h.db, a)).gifts).toHaveLength(3);
    await h.db.query(`UPDATE members SET nickname = 'SampleApple', profile_public = true WHERE id = $1`, [a]);
    expect((await fr.memberPage(h.db, 'SampleApple', null, NOW)).apples).toEqual([2025, 2026]);
  });

  it('will not close a school that holds gifts, and needs a goal to approve', async () => {
    await expect(kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'Vetted' }, NOW)).rejects.toEqual(err('bad_target'));
    await kids.decideSchool(h.db, staff, school, { to: 'approved', note: 'Vetted', targetDollars: 10 }, NOW);
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, NOW);
    await expect(kids.decideSchool(h.db, staff, school, { to: 'closed', note: 'Stop' }, NOW)).rejects.toEqual(err('school_has_gifts'));
    await kids.giveToSchool(h.db, a, { schoolId: school, kind: 'credit', amount: 1 }, NOW);
    await kids.schoolStage(h.db, staff, school, 'bought', 'Ordered', NOW);
    await expect(kids.decideSchool(h.db, staff, school, { to: 'closed', note: 'Stop' }, NOW)).rejects.toEqual(err('school_has_gifts')); // until delivered
    await expect(kids.schoolStage(h.db, staff, school, 'bought', 'Ordered again', NOW)).rejects.toEqual(err('bad_status'));
  });

  it('checks nominations', async () => {
    await expect(kids.nominateSchool(h.db, a, { name: 'X', city: 'Y', state: 'Georgia' }, NOW)).rejects.toEqual(err('school_details'));
  });
});
