import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { inviteFriend, sendInviteReminders, friendJoined } from '../src/server/tell-friend.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-10T12:00:00Z');
const sent = async (template) => (await h.db.query(`SELECT to_email, member_id FROM email_outbox WHERE template = $1`, [template]));

describe('tell a friend (staff to-do #9)', () => {
  it('sends an invite, one reminder after a week, and a note when the friend joins', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleAl' WHERE id = $1`, [a]);
    await expect(inviteFriend(h.db, a, { email: 'nope' }, T0)).rejects.toMatchObject({ code: 'bad_email' });
    await inviteFriend(h.db, a, { email: 'Friend@Example.test', note: 'You would love it' }, T0);
    await inviteFriend(h.db, a, { email: 'friend@example.test' }, T0); // a repeat sends nothing
    expect((await sent('friend_invite')).map((r) => r.to_email)).toEqual(['friend@example.test']);
    expect(await sendInviteReminders(h.db, new Date(T0.getTime() + 3 * 864e5))).toBe(0);
    const week = new Date(T0.getTime() + 8 * 864e5);
    expect(await sendInviteReminders(h.db, week)).toBe(1);
    expect(await sendInviteReminders(h.db, new Date(week.getTime() + 864e5))).toBe(0);
    const f = await h.member('f');
    await friendJoined(h.db, f, 'friend@example.test', week);
    expect((await sent('friend_joined')).map((r) => Number(r.member_id))).toEqual([a]);
    await friendJoined(h.db, f, 'friend@example.test', week);
    expect(await sent('friend_joined')).toHaveLength(1);
  });

  it('does not email a member, and limits invites to 5 a day', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleAl' WHERE id = $1`, [a]);
    const b = await h.member('b');
    const [{ email }] = await h.db.query(`SELECT email FROM members WHERE id = $1`, [b]);
    await inviteFriend(h.db, a, { email }, T0);
    expect(await sent('friend_invite')).toHaveLength(0);
    for (let i = 0; i < 5; i++) await inviteFriend(h.db, a, { email: `f${i}@example.test` }, T0);
    await expect(inviteFriend(h.db, a, { email: 'f9@example.test' }, T0)).rejects.toMatchObject({ code: 'too_many_invites' });
  });
});
