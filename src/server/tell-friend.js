// Tell a friend (staff to-do #9, three parts): the invite email, one reminder a week later if they haven't
// joined, and a note to the member when the friend joins. Emails go through sendEmail (test mode until EMAIL_LIVE).
// Real invitations to non-members also wait for Austin's OK: see tellFriendOpen().
import { ClubError, num, one } from './db.js';
import { sendEmail } from './email.js';

const PER_DAY = 5;
const PER_MONTH = 20;
const REMIND_AFTER_DAYS = 7;
const REMIND_UNTIL_DAYS = 14;
const KEEP_DAYS = 90; // addresses are forgotten after this; a join later than this isn't matched
const ADDRESS_QUIET_DAYS = 30; // one invite per address per 30 days, whoever sends it
const EMAIL = /^[^\s@,;<>()"]{1,64}@[^\s@,;<>()"]{1,190}\.[A-Za-z]{2,}$/;
const LINKISH = /https?:|www\.|@|[a-z0-9-]+\.[a-z]{2,}/i;
const baseAddr = (a) => { const [l, d] = a.replace(/\+[^@]*(?=@)/, '').split('@'); return `${/^(gmail|googlemail)\.com$/.test(d) ? l.replace(/\./g, '') : l}@${d}`; };
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const DAY = 864e5;

/** Real emails to non-members need Austin's OK (CLAUDE.md). Until TELL_A_FRIEND=yes, it works only while email is still in test mode. */
const yes = (v) => String(v || '').toLowerCase() === 'yes'; // same reading as providers.js
export const tellFriendOpen = (env = {}) => !yes(env.EMAIL_LIVE) || yes(env.TELL_A_FRIEND);

/** Send one invite. Every attempt counts toward the caps, and a friend who is already a member (or was invited lately) is not emailed; the answer looks the same. */
export async function inviteFriend(db, memberId, { email, note } = {}, now = new Date(), env = {}) {
  if (!tellFriendOpen(env)) throw new ClubError('not_open', 403);
  const addr = clean(email, 254).toLowerCase();
  if (!EMAIL.test(addr)) throw new ClubError('bad_email');
  const text = clean(note, 300);
  if (text && LINKISH.test(text)) throw new ClubError('bad_note');
  return db.tx(async (t) => {
    const me = one(await t.query(`SELECT nickname, status, review_status FROM members WHERE id = $1 FOR UPDATE`, [memberId]));
    if (!me || me.status !== 'active' || !me.nickname) throw new ClubError('not_a_member', 403);
    const n = (since) => t.query(`SELECT count(*)::int AS n FROM friend_invites WHERE member_id = $1 AND created_at > $2`, [memberId, since]).then((r) => one(r).n);
    if ((await n(new Date(now.getTime() - DAY))) >= PER_DAY || (await n(new Date(now.getTime() - 30 * DAY))) >= PER_MONTH) throw new ClubError('too_many_invites', 429);
    await t.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [baseAddr(addr)]); // two members inviting one address at once
    const isMember = !!one(await t.query(`SELECT 1 FROM members WHERE email = $1 OR email = $2`, [addr, baseAddr(addr)]));
    const lately = !!one(await t.query(`SELECT 1 FROM friend_invites WHERE base_email = $1 AND NOT skipped AND created_at > $2`, [baseAddr(addr), new Date(now.getTime() - ADDRESS_QUIET_DAYS * DAY)]));
    const skip = isMember || lately;
    await t.query(`INSERT INTO friend_invites (member_id, email, base_email, note, created_at, skipped) VALUES ($1, $2, $3, $4, $5, $6)`, [memberId, addr, baseAddr(addr), text || null, now, skip]);
    if (!skip) await sendEmail(t, { to: addr, template: 'friend_invite', data: { from: me.nickname, note: text || null } });
    return { sent: true };
  });
}

/** Daily: one reminder to friends who haven't joined after a week; forget addresses after 90 days. */
export async function sendInviteReminders(db, now, env) {
  if (!env || !now) throw new Error('sendInviteReminders needs now and env'); // the switch must never be skipped by accident
  await db.query(`DELETE FROM friend_invites WHERE created_at <= $1`, [new Date(now.getTime() - KEEP_DAYS * DAY)]); // forgetting addresses never waits on the switch
  if (!tellFriendOpen(env)) return 0; // off means off: no reminders either, and nothing is stamped
  const rows = await db.query(
    `SELECT i.id, i.email, m.nickname FROM friend_invites i JOIN members m ON m.id = i.member_id
     WHERE i.reminded_at IS NULL AND i.joined_at IS NULL AND NOT i.skipped AND i.created_at <= $1 AND i.created_at > $2 AND m.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM members x WHERE x.email = i.email)`, [new Date(now.getTime() - REMIND_AFTER_DAYS * DAY), new Date(now.getTime() - REMIND_UNTIL_DAYS * DAY)]); // late invites never get a stale "reminder" when the switch is turned on
  for (const r of rows) {
    await db.query(`UPDATE friend_invites SET reminded_at = $2 WHERE id = $1`, [r.id, now]);
    await sendEmail(db, { to: r.email, template: 'friend_invite_reminder', data: { from: r.nickname } });
  }
  return rows.length;
}

/** Called after someone joins: tell the member who invited that address, once. It never names the new member. */
export async function friendJoined(db, newMemberId, email, now = new Date()) {
  const rows = await db.query(
    `UPDATE friend_invites SET joined_member_id = $1, joined_at = $3 WHERE email = $2 AND joined_at IS NULL AND NOT skipped AND created_at > $4 RETURNING member_id`,
    [newMemberId, String(email).toLowerCase(), now, new Date(now.getTime() - KEEP_DAYS * DAY)]);
  for (const r of rows) await sendEmail(db, { memberId: num(r.member_id), template: 'friend_joined', data: {} });
}
