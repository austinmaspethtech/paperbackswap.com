// Bot protection (launch item C9). Two rules from the 2026 Turnstile lockouts:
//   1. Known members never see a human check just for signing in. It appears only when joining,
//      or after several wrong passwords in a row.
//   2. Nobody is ever locked out: the emailed code always works, even when the human check can't
//      load (old Firefox, old Macs, blockers). The code itself is rate limited per email.
// Rate limits are counted in the rate_events table. Emails and IP addresses are stored only as hashes.
import { ClubError, one } from './db.js';
import { sha256 } from './auth.js';

export const LIMITS = {
  // [events allowed, window in minutes]
  joinPerIp: [10, 60],            // join codes asked for, per IP address
  codePerIp: [30, 60],            // sign-in or reset codes asked for, per IP address
  sampleCodePerIp: [600, 60],     // test mode only: Sample member sign-in codes, per IP address
  passwordPerIp: [40, 15],        // password tries, per IP address
  failsBeforeCheck: [3, 15],      // wrong passwords for one email before the human check appears
  failsHardStop: [20, 60],        // wrong passwords for one email, even with the check: then emailed code only
  closePerMember: [5, 60],        // close-account tries
};

export const bucket = async (kind, value) => `${kind}:${(await sha256(String(value || '').toLowerCase())).slice(0, 32)}`;

export async function countRecent(db, b, minutes, now = new Date()) {
  return one(await db.query(`SELECT count(*)::int AS n FROM rate_events WHERE bucket = $1 AND at > $2`,
    [b, new Date(now.getTime() - minutes * 60e3)])).n;
}

export async function note(db, b, now = new Date()) {
  await db.query(`INSERT INTO rate_events (bucket, at) VALUES ($1, $2)`, [b, now]);
}

/** Count one event and refuse (429) if the limit is already used up. */
export async function limit(db, kind, value, [max, minutes], now = new Date(), code = 'slow_down') {
  if (!value) return;
  const b = await bucket(kind, value);
  if ((await countRecent(db, b, minutes, now)) >= max) throw new ClubError(code, 429);
  await note(db, b, now);
}

/** Old rows aren't needed after a day. Called from the 15-minute sweep. */
export async function sweepRateEvents(db, now = new Date()) {
  await db.query(`DELETE FROM rate_events WHERE at < $1`, [new Date(now.getTime() - 864e5)]);
}

/**
 * The human check: Cloudflare Turnstile. TURNSTILE_SECRET (a Cloudflare secret Austin adds) switches it on;
 * TURNSTILE_SITE_KEY is the public half the page shows. Without them (test mode) every check passes.
 */
export const humanCheckOn = (env = {}) => !!(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY);

export async function passesHumanCheck(env, token, ip, fetchFn = globalThis.fetch) {
  if (!humanCheckOn(env)) return true;
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  try {
    const body = new FormData();
    body.append('secret', env.TURNSTILE_SECRET);
    body.append('response', token);
    if (ip) body.append('remoteip', ip);
    const r = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const out = await r.json();
    return out.success === true;
  } catch {
    // Cloudflare unreachable: don't punish the person. Rate limits still apply.
    return true;
  }
}

/** Throws 'human_check' (the page then shows the check) unless the token passes. */
export async function requireHuman(env, token, ip, fetchFn) {
  if (!(await passesHumanCheck(env, token, ip, fetchFn))) throw new ClubError('human_check', 403);
}
