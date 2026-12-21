// Tell a friend (staff to-do #9, three parts): the invite email, one reminder a week later if they haven't
// joined, and a note to the member when the friend joins. Emails go through sendEmail (test mode until EMAIL_LIVE).
import { ClubError, num, one } from './db.js';
import { sendEmail } from './email.js';

const PER_DAY = 5;
const PER_MONTH = 20;
const REMIND_AFTER_DAYS = 7;
const EMAIL = /^[^\s@,;<>()"]{1,64}@[^\s@,;<>()"]{1,190}\.[A-Za-z]{2,}$/;
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Send one invite. A friend who is already a member, or was already invited by this member, is not emailed; the answer looks the same. */
export async function inviteFriend(db, memberId, { email, note } = {}, now = new Date()) {
  const addr = clean(email, 254).toLowerCase();
  if (!EMAIL.test(addr)) throw new ClubError('bad_email');
  const me = one(await db.query(`SELECT nickname, status FROM members WHERE id = $1`, [memberId]));
  if (!me || me.status !== 'active' || !me.nickname) throw new ClubError('not_a_member', 403);
  const day = one(await db.query(`SELECT count(*)::int AS n FROM friend_invites WHERE member_id = $1 AND created_at > $2`, [memberId, new Date(now.getTime() - 864e5)])).n;
  const month = one(await db.query(`SELECT count(*)::int AS n FROM friend_invites WHERE member_id = $1 AND created_at > $2`, [memberId, new Date(now.getTime() - 30 * 864e5)])).n;
  if (day >= PER_DAY || month >= PER_MONTH) throw new ClubError('too_many_invites', 429);
  const member = one(await db.query(`SELECT 1 FROM members WHERE lower(email) = $1`, [addr]));
  const text = clean(note, 300);
  const row = member ? null : one(await db.query(
    `INSERT INTO friend_invites (member_id, email, note, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING id`, [memberId, addr, text || null, now]));
  if (row) await sendEmail(db, { to: addr, template: 'friend_invite', data: { from: me.nickname, note: text || null } });
  return { sent: true };
}

/** Daily: one reminder to friends who haven't joined after a week. Never more than one. */
export async function sendInviteReminders(db, now = new Date()) {
  const rows = await db.query(
    `SELECT i.id, i.email, m.nickname FROM friend_invites i JOIN members m ON m.id = i.member_id
     WHERE i.reminded_at IS NULL AND i.joined_at IS NULL AND i.created_at <= $1 AND m.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM members x WHERE lower(x.email) = i.email)`, [new Date(now.getTime() - REMIND_AFTER_DAYS * 864e5)]);
  for (const r of rows) {
    await db.query(`UPDATE friend_invites SET reminded_at = $2 WHERE id = $1`, [r.id, now]);
    await sendEmail(db, { to: r.email, template: 'friend_invite_reminder', data: { from: r.nickname } });
  }
  return rows.length;
}

/** Called when someone joins: tell each member who invited that address, once. */
export async function friendJoined(db, newMemberId, email, now = new Date()) {
  const rows = await db.query(
    `UPDATE friend_invites SET joined_member_id = $1, joined_at = $3 WHERE email = $2 AND joined_at IS NULL RETURNING member_id`, [newMemberId, String(email).toLowerCase(), now]);
  const nick = one(await db.query(`SELECT nickname FROM members WHERE id = $1`, [newMemberId]))?.nickname;
  for (const r of rows) await sendEmail(db, { memberId: num(r.member_id), template: 'friend_joined', data: { friend: nick || 'Your friend' } });
}
