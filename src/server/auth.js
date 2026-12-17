// Sign-in: email and password, or an emailed one-time code (always available, so nobody is locked out),
// plus "forgot my password" and cookie sessions. Codes and session tokens are stored only as SHA-256 hashes;
// passwords as scrypt hashes (passwords.js). Old-site passwords wait on Daniel's export (D2): see verifyLegacy.
import { ClubError, one, num } from './db.js';
import { hashPassword, verifyPassword, needsRehash, burnTime, passwordProblem } from './passwords.js';
import { LIMITS, bucket, countRecent, note, requireHuman } from './human.js';

export const AUTH = {
  codeMinutes: 15,
  codesPerHour: 5,
  attemptsPerCode: 5,
  sessionDays: 30,
  cookie: 'pbs_session',
};

const enc = new TextEncoder();
export async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomCode() {
  // 6 digits, no modulo bias.
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294000000);
  return String(a[0] % 1000000).padStart(6, '0');
}

function randomToken() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const cleanEmail = (e) => String(e || '').trim().toLowerCase();
/** What an unknown nickname resolves to: an address that matches nobody. */
export const UNKNOWN_NICKNAME = 'unknown-nickname@nickname.invalid';
export const NICKNAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$/;

/**
 * Members sign in with their email or their nickname. A nickname is looked up to its email; an unknown
 * nickname becomes an address that matches nobody, so the answer is the same as for an unknown email
 * (nobody can test which nicknames or emails belong to members).
 */
export async function loginEmail(db, login) {
  const raw = String(login || '').trim();
  if (raw.includes('@') || raw.length < 2 || raw.length > 40) return cleanEmail(raw);
  const m = one(await db.query(`SELECT email FROM members WHERE lower(nickname) = lower($1) AND email IS NOT NULL LIMIT 1`, [raw]));
  return m ? cleanEmail(m.email) : UNKNOWN_NICKNAME;
}

const later = (now, ms) => new Date(now.getTime() + ms);

/**
 * Step 1: email a code. Always answers the same way, so nobody can test which emails are members.
 * `mailer.send({ memberId, template, data })` is the email adapter (test mode writes to email_outbox).
 */
export async function startSignIn(db, mailer, email, now = new Date()) {
  const addr = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new ClubError('bad_email');
  const m = one(await db.query(`SELECT id FROM members WHERE email = $1 AND status = 'active'`, [addr]));
  if (!m) return { sent: true };
  const recent = one(await db.query(`SELECT count(*)::int AS n FROM sign_in_codes WHERE member_id = $1 AND created_at > $2`, [m.id, later(now, -3600e3)]));
  // Sample tester accounts (@example.test) aren't limited, so testers can sign in as often as they need.
  if (recent.n >= AUTH.codesPerHour && !addr.endsWith('@example.test')) throw new ClubError('too_many_codes', 429);
  const code = randomCode();
  await db.query(`INSERT INTO sign_in_codes (member_id, code_hash, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
    [m.id, await sha256(code), now, later(now, AUTH.codeMinutes * 60e3)]);
  await mailer.send({ memberId: num(m.id), template: 'sign_in_code', data: { code, minutes: AUTH.codeMinutes } });
  // Test mode only: Sample members (reserved example.test addresses, never real people) see their code on screen.
  if (mailer.mode === 'test-outbox' && addr.endsWith('@example.test')) return { sent: true, testCode: code };
  return { sent: true };
}

/** Step 2: check the code and open a session. Returns the cookie token (only ever sent to the browser). */
export async function finishSignIn(db, email, code, now = new Date()) {
  const addr = cleanEmail(email);
  const typed = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(typed)) throw new ClubError('bad_code');
  // The tx returns null on a wrong code (instead of throwing) so the attempt count is kept.
  const out = await db.tx(async (t) => {
    const row = one(await t.query(
      `SELECT c.id, c.member_id, c.code_hash, c.attempts FROM sign_in_codes c JOIN members m ON m.id = c.member_id
       WHERE m.email = $1 AND m.status = 'active' AND c.used_at IS NULL AND c.expires_at > $2
       ORDER BY c.created_at DESC LIMIT 1 FOR UPDATE OF c`, [addr, now]));
    if (!row || row.attempts >= AUTH.attemptsPerCode) throw new ClubError('bad_code');
    if (!sameText(await sha256(typed), row.code_hash)) {
      await t.query(`UPDATE sign_in_codes SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
      return null;
    }
    await t.query(`UPDATE sign_in_codes SET used_at = $2 WHERE id = $1`, [row.id, now]);
    return openSession(t, num(row.member_id), now);
  });
  if (!out) throw new ClubError('bad_code');
  return out;
}

/** The signed-in member for a cookie token, or null. */
export async function memberForSession(db, token, now = new Date()) {
  if (!token) return null;
  const m = one(await db.query(
    `SELECT m.id, m.first_name, m.nickname, m.is_staff FROM sessions s JOIN members m ON m.id = s.member_id
     WHERE s.token_hash = $1 AND s.expires_at > $2 AND m.status = 'active'`, [await sha256(token), now]));
  return m && { id: num(m.id), firstName: m.first_name, nickname: m.nickname, isStaff: !!m.is_staff };
}

export async function signOut(db, token) {
  if (token) await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [await sha256(token)]);
}

/** A new 30-day session. Returns the cookie token (only ever sent to the browser). */
export async function openSession(q, memberId, now = new Date()) {
  const token = randomToken();
  await q.query(`INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
    [await sha256(token), memberId, now, later(now, AUTH.sessionDays * 864e5)]);
  return { token, memberId, maxAge: AUTH.sessionDays * 86400 };
}

const isSample = (addr) => addr.endsWith('@example.test');

// ---------- Password sign-in (C7) ----------

/**
 * Email and password. Wrong passwords for one email: after 3 in 15 minutes the human check appears;
 * after 20 in an hour only the emailed code works for a while (it always does). The answer is the same
 * whether or not the email belongs to a member, and takes the same time.
 * ctx = { env, ip, fetch, humanToken }
 */
export async function passwordSignIn(db, email, password, ctx = {}, now = new Date()) {
  const addr = cleanEmail(email);
  const pw = String(password ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new ClubError('bad_email');
  if (!pw || pw.length > 1024) throw new ClubError('bad_password');
  if (ctx.ip) {
    const ipB = await bucket('pw:ip', ctx.ip);
    if ((await countRecent(db, ipB, LIMITS.passwordPerIp[1], now)) >= LIMITS.passwordPerIp[0]) throw new ClubError('slow_down', 429);
    await note(db, ipB, now);
  }
  const failB = await bucket('pw_fail:email', addr);
  if ((await countRecent(db, failB, LIMITS.failsHardStop[1], now)) >= LIMITS.failsHardStop[0]) throw new ClubError('use_code', 429);
  if ((await countRecent(db, failB, LIMITS.failsBeforeCheck[1], now)) >= LIMITS.failsBeforeCheck[0]) {
    await requireHuman(ctx.env, ctx.humanToken, ctx.ip, ctx.fetch);
  }
  const m = one(await db.query(`SELECT id, password_hash, password_scheme FROM members WHERE email = $1 AND status = 'active'`, [addr]));
  let result = 'wrong';
  if (m) result = await verifyPassword(m.password_scheme, m.password_hash, pw);
  else await burnTime(pw);
  if (result !== 'ok') {
    await note(db, failB, now);
    // An old-site password we can't check yet looks the same as a wrong one; the page offers the emailed code.
    throw new ClubError('bad_password');
  }
  if (needsRehash(m.password_scheme, m.password_hash)) {
    await db.query(`UPDATE members SET password_hash = $2, password_scheme = 'scrypt', password_set_at = $3 WHERE id = $1`, [m.id, await hashPassword(pw), now]);
  }
  await db.query(`DELETE FROM rate_events WHERE bucket = $1`, [failB]);
  return openSession(db, num(m.id), now);
}

// ---------- Codes sent to an email address (joining and password resets) ----------

/** Store a new code for (purpose, email) and return it. Limited to 5 an hour per email (not Sample testers). */
export async function newEmailCode(db, purpose, addr, now = new Date()) {
  const recent = one(await db.query(`SELECT count(*)::int AS n FROM email_codes WHERE purpose = $1 AND email = $2 AND created_at > $3`,
    [purpose, addr, later(now, -3600e3)]));
  if (recent.n >= AUTH.codesPerHour && !isSample(addr)) throw new ClubError('too_many_codes', 429);
  const code = randomCode();
  await db.query(`INSERT INTO email_codes (purpose, email, code_hash, created_at, expires_at) VALUES ($1, $2, $3, $4, $5)`,
    [purpose, addr, await sha256(code), now, later(now, AUTH.codeMinutes * 60e3)]);
  return code;
}

/**
 * Use up the newest unexpired code for (purpose, email) inside transaction t. Wrong codes count toward
 * 5 tries. Returns true or false; a false must not roll back (so the try is counted).
 */
export async function useEmailCode(t, purpose, addr, typed, now = new Date()) {
  const row = one(await t.query(
    `SELECT id, code_hash, attempts FROM email_codes WHERE purpose = $1 AND email = $2 AND used_at IS NULL AND expires_at > $3
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [purpose, addr, now]));
  if (!row || row.attempts >= AUTH.attemptsPerCode) return false;
  if (!sameText(await sha256(typed), row.code_hash)) {
    await t.query(`UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    return false;
  }
  await t.query(`UPDATE email_codes SET used_at = $2 WHERE id = $1`, [row.id, now]);
  return true;
}

export const cleanCode = (code) => {
  const typed = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(typed)) throw new ClubError('bad_code');
  return typed;
};

// ---------- Forgot my password ----------

/** Email a reset code. Same answer for every address. */
export async function startReset(db, mailer, email, now = new Date()) {
  const addr = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new ClubError('bad_email');
  const m = one(await db.query(`SELECT id FROM members WHERE email = $1 AND status = 'active'`, [addr]));
  if (!m) return { sent: true };
  const code = await newEmailCode(db, 'reset', addr, now);
  await mailer.send({ memberId: num(m.id), template: 'password_reset_code', data: { code, minutes: AUTH.codeMinutes } });
  if (mailer.mode === 'test-outbox' && isSample(addr)) return { sent: true, testCode: code };
  return { sent: true };
}

/** Check the reset code, save the new password, sign out everywhere else, and sign in here. */
export async function finishReset(db, mailer, email, code, password, now = new Date()) {
  const addr = cleanEmail(email);
  const typed = cleanCode(code);
  const m0 = one(await db.query(`SELECT nickname FROM members WHERE email = $1`, [addr]));
  const problem = passwordProblem(password, { email: addr, nickname: m0?.nickname });
  if (problem) throw new ClubError(problem);
  const hash = await hashPassword(String(password));
  const out = await db.tx(async (t) => {
    const ok = await useEmailCode(t, 'reset', addr, typed, now);
    if (!ok) return null;
    const m = one(await t.query(`SELECT id FROM members WHERE email = $1 AND status = 'active' FOR UPDATE`, [addr]));
    if (!m) return null;
    await t.query(`UPDATE members SET password_hash = $2, password_scheme = 'scrypt', password_set_at = $3 WHERE id = $1`, [m.id, hash, now]);
    await t.query(`DELETE FROM sessions WHERE member_id = $1`, [m.id]);
    return openSession(t, num(m.id), now);
  });
  if (!out) throw new ClubError('bad_code');
  await db.query(`DELETE FROM rate_events WHERE bucket = $1`, [await bucket('pw_fail:email', addr)]);
  await mailer.send({ memberId: out.memberId, template: 'password_changed', data: {} });
  return out;
}

/**
 * Set or change the password while signed in. If one is already set, the current one is needed.
 * Every other session is signed out; the one in use stays.
 */
export async function changePassword(db, mailer, memberId, current, next, keepToken, now = new Date()) {
  const m = one(await db.query(`SELECT email, nickname, password_hash, password_scheme FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!m) throw new ClubError('not_a_member', 403);
  if (m.password_hash) {
    const r = await verifyPassword(m.password_scheme, m.password_hash, String(current ?? ''));
    // An old-site password we can't check yet doesn't block setting a new one: the member is signed in.
    if (r === 'wrong') throw new ClubError('bad_current_password');
  }
  const problem = passwordProblem(next, { email: m.email, nickname: m.nickname });
  if (problem) throw new ClubError(problem);
  await db.query(`UPDATE members SET password_hash = $2, password_scheme = 'scrypt', password_set_at = $3 WHERE id = $1`,
    [memberId, await hashPassword(String(next)), now]);
  await db.query(`DELETE FROM sessions WHERE member_id = $1 AND token_hash <> $2`, [memberId, keepToken ? await sha256(keepToken) : '']);
  await mailer.send({ memberId, template: 'password_changed', data: {} });
  return { changed: true };
}

/** Whether a password is set (for My Account). */
export async function passwordState(db, memberId) {
  const m = one(await db.query(`SELECT password_hash IS NOT NULL AS has, password_scheme, password_set_at FROM members WHERE id = $1`, [memberId]));
  return { hasPassword: !!m?.has, oldSitePassword: !!m?.has && m.password_scheme !== 'scrypt', setAt: m?.password_set_at ? new Date(m.password_set_at).toISOString() : null };
}
