// Sign-in with an emailed one-time code, and cookie sessions. Codes and session tokens are
// stored only as SHA-256 hashes. Passwords come later, once the member export (Daniel) shows the old hash scheme.
import { ClubError, one, num } from './db.js';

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

function randomCode() {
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

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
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
    const token = randomToken();
    await t.query(`INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
      [await sha256(token), row.member_id, now, later(now, AUTH.sessionDays * 864e5)]);
    return { token, memberId: num(row.member_id), maxAge: AUTH.sessionDays * 86400 };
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
