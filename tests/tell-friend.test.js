import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { inviteFriend, sendInviteReminders, friendJoined, tellFriendOpen } from '../src/server/tell-friend.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-10T12:00:00Z');
const sent = async (template) => (await h.db.query(`SELECT to_email, member_id FROM email_outbox WHERE template = $1`, [template]));
const named = async (key) => { const id = await h.member(key); await h.db.query(`UPDATE members SET nickname = $2 WHERE id = $1`, [id, `Sample${key}`]); return id; };

describe('tell a friend (staff to-do #9)', () => {
  it('sends an invite, one reminder after a week, and a note that never names the friend', async () => {
    const a = await named('a');
    await expect(inviteFriend(h.db, a, { email: 'nope' }, T0)).rejects.toMatchObject({ code: 'bad_email' });
    await expect(inviteFriend(h.db, a, { email: 'x@example.test', note: 'see www.spam.example' }, T0)).rejects.toMatchObject({ code: 'bad_note' });
    await inviteFriend(h.db, a, { email: 'Friend@Example.test', note: 'You would love it' }, T0);
    await inviteFriend(h.db, a, { email: 'friend@example.test' }, T0); // a repeat sends nothing
    expect((await sent('friend_invite')).map((r) => r.to_email)).toEqual(['friend@example.test']);
    expect(await sendInviteReminders(h.db, new Date(T0.getTime() + 3 * 864e5), {})).toBe(0);
    const week = new Date(T0.getTime() + 8 * 864e5);
    expect(await sendInviteReminders(h.db, week, {})).toBe(1);
    expect(await sendInviteReminders(h.db, new Date(week.getTime() + 864e5), {})).toBe(0);
    const f = await named('f');
    await friendJoined(h.db, f, 'friend@example.test', week);
    expect((await sent('friend_joined')).map((r) => Number(r.member_id))).toEqual([a]);
    expect(JSON.stringify(await h.db.query(`SELECT data FROM email_outbox WHERE template = 'friend_joined'`))).not.toContain('Samplef');
    await friendJoined(h.db, f, 'friend@example.test', week);
    expect(await sent('friend_joined')).toHaveLength(1);
  });

  it('does not email a member or an address invited lately, and the cap cannot be used to tell them apart', async () => {
    const a = await named('a');
    const b = await named('b');
    const [{ email }] = await h.db.query(`SELECT email FROM members WHERE id = $1`, [b]);
    await inviteFriend(h.db, a, { email: 'one@example.test' }, T0);
    await inviteFriend(h.db, b, { email: 'one@example.test' }, T0); // someone invited them lately: skipped
    await inviteFriend(h.db, a, { email }, T0); // already a member: skipped, still counts
    expect(await sent('friend_invite')).toHaveLength(1);
    for (let i = 0; i < 2; i++) await inviteFriend(h.db, a, { email: `f${i}@example.test` }, T0);
    await inviteFriend(h.db, a, { email: 'two@example.test' }, T0);
    // 5 attempts used: the sixth fails whether or not the address is a member.
    await expect(inviteFriend(h.db, a, { email }, T0)).rejects.toMatchObject({ code: 'too_many_invites' });
    await expect(inviteFriend(h.db, a, { email: 'new@example.test' }, T0)).rejects.toMatchObject({ code: 'too_many_invites' });
  });

  it('holds the daily cap under parallel requests and a monthly cap of 20', async () => {
    const a = await named('a');
    const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => inviteFriend(h.db, a, { email: `p${i}@example.test` }, T0)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    for (let d = 1; d <= 3; d++) for (let i = 0; i < 5; i++) await inviteFriend(h.db, a, { email: `d${d}${i}@example.test` }, new Date(T0.getTime() + d * 864e5));
    await expect(inviteFriend(h.db, a, { email: 'late@example.test' }, new Date(T0.getTime() + 4 * 864e5))).rejects.toMatchObject({ code: 'too_many_invites' });
  });

  it('counts +tag variants of one inbox once, and refuses links in the note', async () => {
    const a = await named('a');
    const b = await named('b');
    await inviteFriend(h.db, a, { email: 'victim+1@example.test' }, T0);
    await inviteFriend(h.db, b, { email: 'victim+2@example.test' }, T0);
    expect(await sent('friend_invite')).toHaveLength(1);
    for (const note of ['see bit.ly/abc', 'cheap-pills.shop', 'bob@evil.tv']) await expect(inviteFriend(h.db, a, { email: 'x@example.test', note }, T0)).rejects.toMatchObject({ code: 'bad_note' });
  });

  it('stops reminders too while real email is not approved', async () => {
    const a = await named('a');
    await inviteFriend(h.db, a, { email: 'friend@example.test' }, T0);
    const later = new Date(T0.getTime() + 8 * 864e5);
    expect(await sendInviteReminders(h.db, later, { EMAIL_LIVE: 'yes' })).toBe(0);
    expect(await sent('friend_invite_reminder')).toHaveLength(0);
    expect(await sendInviteReminders(h.db, later, { EMAIL_LIVE: 'yes', TELL_A_FRIEND: 'yes' })).toBe(1);
  });

  it('reads EMAIL_LIVE in any case, keeps purging while closed, and sends no stale reminders', async () => {
    expect(tellFriendOpen({ EMAIL_LIVE: 'YES' })).toBe(false);
    expect(tellFriendOpen({ EMAIL_LIVE: 'Yes', TELL_A_FRIEND: 'YES' })).toBe(true);
    const a = await named('a');
    await inviteFriend(h.db, a, { email: 'old@example.test' }, T0);
    await inviteFriend(h.db, a, { email: 'mid@example.test' }, new Date(T0.getTime() + 864e5));
    expect(await sendInviteReminders(h.db, new Date(T0.getTime() + 100 * 864e5), { EMAIL_LIVE: 'yes' })).toBe(0);
    expect(await h.db.query(`SELECT 1 FROM friend_invites`)).toHaveLength(0);
    await inviteFriend(h.db, a, { email: 'late@example.test' }, new Date(T0.getTime() + 101 * 864e5));
    expect(await sendInviteReminders(h.db, new Date(T0.getTime() + 101 * 864e5 + 20 * 864e5), { EMAIL_LIVE: 'yes', TELL_A_FRIEND: 'yes' })).toBe(0); // too late for a "reminder"
    await expect(sendInviteReminders(h.db, T0)).rejects.toThrow();
  });

  it('strips dots only for Gmail', async () => {
    const a = await named('a');
    await inviteFriend(h.db, a, { email: 'j.smith@aol.example' }, T0);
    await inviteFriend(h.db, a, { email: 'jsmith@aol.example' }, T0);
    await inviteFriend(h.db, a, { email: 'j.smith@gmail.com' }, T0);
    await inviteFriend(h.db, a, { email: 'jsmith@gmail.com' }, T0);
    expect((await sent('friend_invite')).map((r) => r.to_email)).toEqual(['j.smith@aol.example', 'jsmith@aol.example', 'j.smith@gmail.com']);
  });

  it('stays closed for real email until Austin turns it on', async () => {
    expect(tellFriendOpen({})).toBe(true);
    expect(tellFriendOpen({ EMAIL_LIVE: 'yes' })).toBe(false);
    expect(tellFriendOpen({ EMAIL_LIVE: 'yes', TELL_A_FRIEND: 'yes' })).toBe(true);
    const a = await named('a');
    await expect(inviteFriend(h.db, a, { email: 'x@example.test' }, T0, { EMAIL_LIVE: 'yes' })).rejects.toMatchObject({ code: 'not_open' });
  });
});
