// Password hashing. New passwords use scrypt from node:crypto, which Cloudflare Workers run natively.
// (Argon2id was the plan, but Workers don't offer it natively and a JavaScript copy is too slow there;
// see docs/decisions.md.) Each stored hash names its scheme and settings, so they can be raised later
// and members are re-hashed quietly the next time they sign in.
//
// Stored format:  scrypt$<log2 N>$<r>$<p>$<salt base64>$<hash base64>
import { scrypt as scryptCb, randomBytes, timingSafeEqual } from 'node:crypto';

// OWASP's scrypt setting for 32 MiB per lane (N=2^15, r=8, p=3). Fits the Worker's 128 MB memory.
export const SCRYPT = { logN: 15, r: 8, p: 3, keyLen: 32 };
export const PASSWORD = { min: 8, max: 128 };

function scrypt(password, salt, { logN, r, p, keyLen }) {
  const N = 2 ** logN;
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize('NFKC'), salt, keyLen, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key))));
}

const b64 = (buf) => Buffer.from(buf).toString('base64');
const unb64 = (s) => Buffer.from(s, 'base64');

export async function hashPassword(password, settings = SCRYPT) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, settings);
  return `scrypt$${settings.logN}$${settings.r}$${settings.p}$${b64(salt)}$${b64(key)}`;
}

function parseScrypt(stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const [logN, r, p] = parts.slice(1, 4).map(Number);
  if (![logN, r, p].every(Number.isInteger) || logN < 10 || logN > 20 || r < 1 || r > 32 || p < 1 || p > 16) return null;
  const key = unb64(parts[5]);
  return { settings: { logN, r, p, keyLen: key.length }, salt: unb64(parts[4]), key };
}

/** True when a stored hash uses weaker settings than today's, so it should be re-hashed after a good sign-in. */
export function needsRehash(scheme, stored) {
  if (scheme !== 'scrypt') return true;
  const s = parseScrypt(stored);
  return !s || s.settings.logN < SCRYPT.logN || s.settings.r < SCRYPT.r || s.settings.p < SCRYPT.p || s.key.length < SCRYPT.keyLen;
}

/**
 * The old site's password format. Waiting on Daniel (launch list D2): until the member export says
 * how the old site stored passwords, imported members can't use their old password and are shown
 * "use an emailed code, or set a new password". Fill this in once the format is known; nothing else changes.
 * Must return true or false, and must compare in constant time.
 */
export async function verifyLegacy(_scheme, _stored, _password) {
  return null; // null = "can't check this format yet"
}

/**
 * Check a password against a member's stored hash.
 * Returns 'ok', 'wrong', 'legacy_unknown' (an old-site hash we can't check yet) or 'none' (no password set).
 */
export async function verifyPassword(scheme, stored, password) {
  if (!stored) return 'none';
  if (scheme === 'scrypt') {
    const s = parseScrypt(stored);
    if (!s) return 'wrong';
    const key = await scrypt(String(password), s.salt, s.settings);
    return key.length === s.key.length && timingSafeEqual(key, s.key) ? 'ok' : 'wrong';
  }
  const legacy = await verifyLegacy(scheme, stored, String(password));
  if (legacy === null) return 'legacy_unknown';
  return legacy ? 'ok' : 'wrong';
}

/** Spend the same time as a real check, so unknown emails can't be spotted by how fast we answer. */
let dummy;
export async function burnTime(password) {
  dummy ||= await hashPassword('not a real password');
  await verifyPassword('scrypt', dummy, password);
}

// A short list of passwords that are always guessed first. Not exhaustive, just the worst offenders.
const COMMON = new Set(('password password1 password12 password123 12345678 123456789 1234567890 qwertyuiop qwerty123 '
  + 'iloveyou letmein1 welcome1 abc12345 11111111 00000000 sunshine1 princess1 football1 baseball1 '
  + 'paperback paperbackswap paperbackswap1 bookworm1 books123 library1 iloveBooks').toLowerCase().split(' '));

/** Returns an error code, or null if the password is fine. Long passphrases are welcome. */
export function passwordProblem(password, { email = '', nickname = '' } = {}) {
  const p = String(password ?? '');
  if (p.length < PASSWORD.min) return 'password_short';
  if (p.length > PASSWORD.max) return 'password_long';
  const low = p.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(p)) return 'password_common';
  const local = String(email).toLowerCase().split('@')[0];
  if ((local.length >= 4 && low.includes(local)) || (nickname && nickname.length >= 4 && low.includes(String(nickname).toLowerCase()))) return 'password_personal';
  return null;
}
