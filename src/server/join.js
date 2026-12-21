// Joining the club (launch item C8) and the new-member bonus.
// Step 1: the joiner gives an email and passes the human check; we email a 6-digit code.
// Step 2: they type the code with their details (18+, US mailing address, posting agreement,
//         nickname, password, membership choice) and the account opens, signed in.
// Paid memberships (Standard, Limited) start once paid in the Kiosk; until then the new member is A la Carte.
import { friendJoined } from './tell-friend.js';
import { ClubError, one, num } from './db.js';
import { AUTH, cleanEmail, cleanCode, newEmailCode, useEmailCode, openSession } from './auth.js';
import { hashPassword, passwordProblem } from './passwords.js';
import { LIMITS, limit, requireHuman, bucket } from './human.js';
import { NEW_MEMBER_BONUS } from '../lib/rules.js';
import { AGREEMENT } from '../lib/agreement.js';

export { AGREEMENT };


const LEVELS = new Set(['standard', 'limited', 'alacarte']);
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP AA AE AP'.split(' '));
const MILITARY = new Set(['AA', 'AE', 'AP']);
const clean = (s, max) => String(s ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, max);
const isSample = (addr) => addr.endsWith('@example.test');
const okEmail = (addr) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr) && addr.length <= 200;

/**
 * Step 1. Always answers { sent: true } so nobody can test which emails are members.
 * If the email already belongs to a member, they get a "you're already a member" note instead of a code.
 * ctx = { env, ip, fetch, humanToken }
 */
export async function startJoin(db, mailer, email, ctx = {}, now = new Date()) {
  const addr = cleanEmail(email);
  if (!okEmail(addr)) throw new ClubError('bad_email');
  await requireHuman(ctx.env, ctx.humanToken, ctx.ip, ctx.fetch);
  await limit(db, 'join:ip', ctx.ip, LIMITS.joinPerIp, now);
  const existing = one(await db.query(`SELECT id, status FROM members WHERE email = $1`, [addr]));
  if (existing) {
    await mailer.send({ memberId: num(existing.id), template: 'join_already_member', data: { closed: existing.status !== 'active' } });
    return { sent: true };
  }
  const code = await newEmailCode(db, 'join', addr, now);
  // No member yet, so the address travels in data.to (the email adapter sends there when memberId is null).
  await mailer.send({ memberId: null, template: 'join_code', data: { to: addr, code, minutes: AUTH.codeMinutes } });
  if (mailer.mode === 'test-outbox' && isSample(addr)) return { sent: true, testCode: code };
  return { sent: true };
}

/** Check everything a joiner typed. Returns clean values, or throws the first problem. */
export function checkJoinForm(body = {}, addr) {
  if (body.adult !== true) throw new ClubError('must_be_adult');
  if (body.agree !== true) throw new ClubError('must_agree');
  if (body.us !== true) throw new ClubError('us_only');
  const firstName = clean(body.firstName, 60);
  const lastName = clean(body.lastName, 60);
  if (!firstName || !lastName) throw new ClubError('name_needed');
  const nickname = clean(body.nickname, 30);
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$/.test(nickname)) throw new ClubError('bad_nickname');
  const a = body.address || {};
  const address = {
    line1: clean(a.line1, 120), line2: clean(a.line2, 120) || null, city: clean(a.city, 60),
    state: clean(a.state, 2).toUpperCase(), zip: clean(a.zip, 10),
  };
  if (!address.line1 || !address.city) throw new ClubError('address_incomplete');
  if (!STATES.has(address.state)) throw new ClubError('bad_state');
  if (!/^\d{5}(-\d{4})?$/.test(address.zip)) throw new ClubError('bad_zip');
  address.military = MILITARY.has(address.state);
  const level = String(body.level || '');
  if (!LEVELS.has(level)) throw new ClubError('pick_membership');
  const problem = passwordProblem(body.password, { email: addr, nickname });
  if (problem) throw new ClubError(problem);
  return { firstName, lastName, nickname, address, level, password: String(body.password) };
}

/** Step 2. Opens the account and signs the new member in. */
export async function finishJoin(db, mailer, email, code, body, now = new Date(), ctx = {}) {
  const addr = cleanEmail(email);
  if (!okEmail(addr)) throw new ClubError('bad_email');
  const typed = cleanCode(code);
  const f = checkJoinForm(body, addr);
  const hash = await hashPassword(f.password);
  // One weak sign for the new-member review: a hash of the network joined from, never the address itself.
  const net = ctx.ip ? await bucket('join-net', ctx.ip) : null;
  const out = await db.tx(async (t) => {
    // Check the nickname and email before using up the code, so a fix-and-retry doesn't need a new code.
    if (one(await t.query(`SELECT 1 FROM members WHERE lower(nickname) = lower($1)`, [f.nickname]))) throw new ClubError('nickname_taken', 409);
    if (one(await t.query(`SELECT 1 FROM members WHERE email = $1`, [addr]))) return { already: true };
    if (!(await useEmailCode(t, 'join', addr, typed, now))) return null;
    const m = one(await t.query(
      `INSERT INTO members (email, first_name, last_name, nickname, password_hash, password_scheme, password_set_at,
         adult_confirmed_at, agreement_version, agreed_at, chosen_level, bonus_eligible, joined_on, created_at, review_status, join_net_hash)
       VALUES ($1, $2, $3, $4, $5, 'scrypt', $6, $6, $7, $6, $8, true, $9, $6, 'pending', $10) RETURNING id`,
      [addr, f.firstName, f.lastName, f.nickname, hash, now, AGREEMENT.version, f.level, now.toISOString().slice(0, 10), net]));
    const id = num(m.id);
    await t.query(`INSERT INTO member_addresses (member_id, line1, line2, city, state, zip, military, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, f.address.line1, f.address.line2, f.address.city, f.address.state, f.address.zip, f.address.military, now]);
    return openSession(t, id, now);
  });
  if (out?.already) throw new ClubError('already_member', 409);
  if (!out) throw new ClubError('bad_code');
  // After the account exists: a problem telling the inviter must never undo the join.
  await friendJoined(db, out.memberId, addr, now).catch((e) => console.error('friend invite match failed', e.message));
  await mailer.send({ memberId: out.memberId, template: 'welcome', data: { nickname: f.nickname, level: f.level, bonus: NEW_MEMBER_BONUS } });
  return { ...out, level: f.level, payNext: f.level !== 'alacarte' };
}

// The new-member bonus is now Welcome Credits: see maybeGiveWelcomeCredits in src/server/rewards.js.
