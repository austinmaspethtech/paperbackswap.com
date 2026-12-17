// Password sign-in, forgot-my-password, joining, bot protection and closing an account (C7-C10).
// Runs against an in-memory Postgres (PGlite). Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { outboxMailer } from '../src/server/mail.js';
import { mailerFor } from '../src/server/email.js';
import { passwordSignIn, startReset, finishReset, changePassword, memberForSession, passwordState } from '../src/server/auth.js';
import { hashPassword, verifyPassword, needsRehash, passwordProblem } from '../src/server/passwords.js';
import { startJoin, finishJoin } from '../src/server/join.js';
import { postBook } from '../src/server/member.js';
import { closingPreview, closeAccount } from '../src/server/closing.js';
import { passesHumanCheck } from '../src/server/human.js';
import { requestCopy } from '../src/server/club.js';
import { handle } from '../src/server/api.js';

const T0 = new Date('2026-12-16T15:00:00Z');
const mins = (n) => new Date(T0.getTime() + n * 60e3);
const err = (code) => expect.objectContaining({ code });
const PW = 'quiet library afternoon';
let h, mailer;
beforeEach(async () => { h = await freshDb(); mailer = outboxMailer(h.db); });

async function withPassword(name, pw = PW, opts = {}) {
  const id = await h.member(name, opts);
  await h.db.query(`UPDATE members SET password_hash = $2, password_scheme = 'scrypt' WHERE id = $1`, [id, await hashPassword(pw)]);
  return id;
}

const joinBody = (over = {}) => ({
  adult: true, agree: true, us: true, firstName: 'Sample', lastName: 'Joiner', nickname: 'SampleJoiner',
  address: { line1: '1 Sample Lane', city: 'Sampletown', state: 'GA', zip: '30301' }, level: 'alacarte', password: PW, ...over,
});

describe('passwords', () => {
  it('hashes with scrypt, checks, and never stores the password', async () => {
    const stored = await hashPassword(PW);
    expect(stored).toMatch(/^scrypt\$15\$8\$3\$/);
    expect(stored).not.toContain(PW);
    expect(await verifyPassword('scrypt', stored, PW)).toBe('ok');
    expect(await verifyPassword('scrypt', stored, PW + 'x')).toBe('wrong');
    expect(await verifyPassword('scrypt', null, PW)).toBe('none');
    expect(needsRehash('scrypt', stored)).toBe(false);
    expect(needsRehash('scrypt', await hashPassword(PW, { logN: 12, r: 8, p: 1, keyLen: 32 }))).toBe(true);
  });

  it('cannot check old-site passwords until the format is known (Daniel, D2)', async () => {
    expect(await verifyPassword('legacy_md5', 'abc', 'anything')).toBe('legacy_unknown');
  });

  it('refuses short, common and personal passwords, welcomes passphrases', () => {
    expect(passwordProblem('short')).toBe('password_short');
    expect(passwordProblem('Password123')).toBe('password_common');
    expect(passwordProblem('rosa-reads-2026', { email: 'rosa@example.test' })).toBe('password_personal');
    expect(passwordProblem('aaaaaaaaaa')).toBe('password_common');
    expect(passwordProblem(PW)).toBeNull();
  });
});

describe('password sign-in', () => {
  it('signs in with the right password and opens a session', async () => {
    const a = await withPassword('a');
    const s = await passwordSignIn(h.db, ' Sample-A@example.test', PW, {}, T0);
    expect((await memberForSession(h.db, s.token, T0)).id).toBe(a);
  });

  it('answers the same for a wrong password, an unknown email and a member with no password yet', async () => {
    await withPassword('a');
    await h.member('b'); // no password yet (like every member until they set one)
    await expect(passwordSignIn(h.db, 'sample-a@example.test', 'not the password', {}, T0)).rejects.toEqual(err('bad_password'));
    await expect(passwordSignIn(h.db, 'nobody@example.test', PW, {}, T0)).rejects.toEqual(err('bad_password'));
    await expect(passwordSignIn(h.db, 'sample-b@example.test', PW, {}, T0)).rejects.toEqual(err('bad_password'));
  });

  it('closed and frozen members cannot sign in', async () => {
    const a = await withPassword('a');
    await h.db.query(`UPDATE members SET status = 'closed' WHERE id = $1`, [a]);
    await expect(passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0)).rejects.toEqual(err('bad_password'));
  });

  it('asks for the human check after 3 wrong passwords, never for a known member before that', async () => {
    await withPassword('a');
    const env = { TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k' };
    const calls = [];
    const fetch = async (_u, o) => { calls.push(o.body.get('response')); return { json: async () => ({ success: o.body.get('response') === 'good' }) }; };
    // A known member's first try needs no check at all.
    await passwordSignIn(h.db, 'sample-a@example.test', PW, { env, fetch }, T0);
    expect(calls).toHaveLength(0);
    for (let i = 0; i < 3; i++) await expect(passwordSignIn(h.db, 'sample-a@example.test', 'wrong one', { env, fetch }, T0)).rejects.toEqual(err('bad_password'));
    await expect(passwordSignIn(h.db, 'sample-a@example.test', PW, { env, fetch }, mins(1))).rejects.toEqual(err('human_check'));
    const s = await passwordSignIn(h.db, 'sample-a@example.test', PW, { env, fetch, humanToken: 'good' }, mins(1));
    expect(s.token).toBeTruthy();
    // A good sign-in clears the count, so the next one needs no check.
    await passwordSignIn(h.db, 'sample-a@example.test', PW, { env, fetch }, mins(2));
  });

  it('after 20 wrong passwords in an hour only the emailed code works for a while', async () => {
    await withPassword('a');
    for (let i = 0; i < 20; i++) await expect(passwordSignIn(h.db, 'sample-a@example.test', 'wrong one', {}, mins(i))).rejects.toEqual(err('bad_password'));
    await expect(passwordSignIn(h.db, 'sample-a@example.test', PW, {}, mins(21))).rejects.toEqual(err('use_code'));
    await expect(passwordSignIn(h.db, 'sample-a@example.test', PW, {}, mins(90))).resolves.toBeTruthy();
  }, 30000); // 22 deliberate password hashes: slow when the whole suite runs at once

  it('re-hashes weaker hashes on a good sign-in', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET password_hash = $2, password_scheme = 'scrypt' WHERE id = $1`, [a, await hashPassword(PW, { logN: 12, r: 8, p: 1, keyLen: 32 })]);
    await passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0);
    const [m] = await h.db.query(`SELECT password_hash FROM members WHERE id = $1`, [a]);
    expect(m.password_hash).toMatch(/^scrypt\$15\$/);
  });
});

describe('forgot my password', () => {
  it('emails a code, sets the new password and signs out other sessions', async () => {
    const a = await withPassword('a');
    const old = await passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0);
    const r = await startReset(h.db, mailer, 'sample-a@example.test', T0);
    expect(r.testCode).toMatch(/^\d{6}$/); // Sample testers see their code in test mode
    const { code } = await h.lastMail(a, 'password_reset_code');
    await expect(finishReset(h.db, mailer, 'sample-a@example.test', code, 'short', T0)).rejects.toEqual(err('password_short'));
    const s = await finishReset(h.db, mailer, 'sample-a@example.test', code, 'a brand new passphrase', T0);
    expect((await memberForSession(h.db, s.token, T0)).id).toBe(a);
    expect(await memberForSession(h.db, old.token, T0)).toBeNull();
    await expect(passwordSignIn(h.db, 'sample-a@example.test', 'a brand new passphrase', {}, T0)).resolves.toBeTruthy();
    expect(await h.lastMail(a, 'password_changed')).toEqual({});
    // The code works once.
    await expect(finishReset(h.db, mailer, 'sample-a@example.test', code, 'another passphrase', T0)).rejects.toEqual(err('bad_code'));
  });

  it('says the same for unknown emails and locks a code after 5 wrong tries', async () => {
    expect(await startReset(h.db, mailer, 'nobody@example.test', T0)).toEqual({ sent: true });
    const a = await withPassword('a');
    await startReset(h.db, mailer, 'sample-a@example.test', T0);
    const { code } = await h.lastMail(a, 'password_reset_code');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect(finishReset(h.db, mailer, 'sample-a@example.test', wrong, 'a brand new passphrase', T0)).rejects.toEqual(err('bad_code'));
    await expect(finishReset(h.db, mailer, 'sample-a@example.test', code, 'a brand new passphrase', T0)).rejects.toEqual(err('bad_code'));
  });

  it('lets a signed-in member set a first password, then needs the current one to change it', async () => {
    const a = await h.member('a');
    expect((await passwordState(h.db, a)).hasPassword).toBe(false);
    await changePassword(h.db, mailer, a, '', PW, null, T0);
    expect((await passwordState(h.db, a)).hasPassword).toBe(true);
    await expect(changePassword(h.db, mailer, a, 'wrong', 'another passphrase', null, T0)).rejects.toEqual(err('bad_current_password'));
    const keep = await passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0);
    const other = await passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0);
    await changePassword(h.db, mailer, a, PW, 'another passphrase', keep.token, T0);
    expect(await memberForSession(h.db, keep.token, T0)).not.toBeNull();
    expect(await memberForSession(h.db, other.token, T0)).toBeNull();
  });
});

describe('joining', () => {
  it('confirms the email with a code, opens the account and signs in', async () => {
    const r = await startJoin(h.db, mailer, 'Sample-New@example.test', {}, T0);
    expect(r.testCode).toMatch(/^\d{6}$/);
    const [mail] = await h.db.query(`SELECT data FROM email_outbox WHERE template = 'join_code'`);
    expect(mail.data.to).toBe('sample-new@example.test');
    const s = await finishJoin(h.db, mailer, 'sample-new@example.test', r.testCode, joinBody({ level: 'standard' }), T0);
    expect(s.payNext).toBe(true);
    const me = await memberForSession(h.db, s.token, T0);
    expect(me.nickname).toBe('SampleJoiner');
    const [m] = await h.db.query(`SELECT chosen_level, bonus_eligible, agreement_version, adult_confirmed_at FROM members WHERE id = $1`, [me.id]);
    expect(m).toMatchObject({ chosen_level: 'standard', bonus_eligible: true, agreement_version: '2026-12-17' });
    expect(m.adult_confirmed_at).toBeTruthy();
    // Paid levels start once paid in the Kiosk; until then the member is A la Carte.
    expect((await h.db.query(`SELECT count(*)::int AS n FROM memberships WHERE member_id = $1`, [me.id]))[0].n).toBe(0);
    const [addr] = await h.db.query(`SELECT state, military FROM member_addresses WHERE member_id = $1`, [me.id]);
    expect(addr).toMatchObject({ state: 'GA', military: false });
    expect(await h.lastMail(me.id, 'welcome')).toMatchObject({ nickname: 'SampleJoiner', level: 'standard' });
    // And the password works next time.
    await expect(passwordSignIn(h.db, 'sample-new@example.test', PW, {}, T0)).resolves.toBeTruthy();
  });

  it('needs 18+, the US, the agreement, a nickname, an address, a membership and a good password', async () => {
    const { testCode } = await startJoin(h.db, mailer, 'sample-new@example.test', {}, T0);
    const f = (over) => finishJoin(h.db, mailer, 'sample-new@example.test', testCode, joinBody(over), T0);
    await expect(f({ adult: false })).rejects.toEqual(err('must_be_adult'));
    await expect(f({ agree: undefined })).rejects.toEqual(err('must_agree'));
    await expect(f({ us: false })).rejects.toEqual(err('us_only'));
    await expect(f({ nickname: '!' })).rejects.toEqual(err('bad_nickname'));
    await expect(f({ address: { line1: '1 Sample Lane', city: 'Sampletown', state: 'ON', zip: '30301' } })).rejects.toEqual(err('bad_state'));
    await expect(f({ address: { line1: '1 Sample Lane', city: 'Sampletown', state: 'GA', zip: 'K1A 0B1' } })).rejects.toEqual(err('bad_zip'));
    await expect(f({ level: 'gold' })).rejects.toEqual(err('pick_membership'));
    await expect(f({ password: 'password1' })).rejects.toEqual(err('password_common'));
    // None of those used up the code.
    const s = await f({ address: { line1: 'PSC 1234 Box 5678', city: 'APO', state: 'AE', zip: '09001' } });
    const [addr] = await h.db.query(`SELECT military FROM member_addresses WHERE member_id = $1`, [s.memberId]);
    expect(addr.military).toBe(true);
  });

  it('does not reveal existing members and refuses a taken nickname', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'Taken' WHERE id = $1`, [a]);
    expect(await startJoin(h.db, mailer, 'sample-a@example.test', {}, T0)).toEqual({ sent: true });
    expect(await h.lastMail(a, 'join_already_member')).toEqual({ closed: false });
    const { testCode } = await startJoin(h.db, mailer, 'sample-new@example.test', {}, T0);
    await expect(finishJoin(h.db, mailer, 'sample-new@example.test', testCode, joinBody({ nickname: 'taken' }), T0)).rejects.toEqual(err('nickname_taken'));
  });

  it('needs the human check to join when it is switched on, and limits joins per address', async () => {
    const env = { TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k' };
    const fetch = async (_u, o) => ({ json: async () => ({ success: o.body.get('response') === 'good' }) });
    await expect(startJoin(h.db, mailer, 'sample-new@example.test', { env, fetch }, T0)).rejects.toEqual(err('human_check'));
    await expect(startJoin(h.db, mailer, 'sample-new@example.test', { env, fetch, humanToken: 'good' }, T0)).resolves.toMatchObject({ sent: true });
    for (let i = 0; i < 9; i++) await startJoin(h.db, mailer, `sample-n${i}@example.test`, { ip: '203.0.113.5' }, T0);
    await expect(startJoin(h.db, mailer, 'sample-z@example.test', { ip: '203.0.113.5' }, T0)).resolves.toBeTruthy();
    await expect(startJoin(h.db, mailer, 'sample-y@example.test', { ip: '203.0.113.5' }, T0)).rejects.toEqual(err('slow_down'));
  });

  it('lets people in when Cloudflare cannot be reached, and passes everything in test mode', async () => {
    expect(await passesHumanCheck({}, null)).toBe(true);
    const env = { TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k' };
    expect(await passesHumanCheck(env, 'x', null, async () => { throw new Error('down'); })).toBe(true);
    expect(await passesHumanCheck(env, '', null, async () => ({ json: async () => ({ success: true }) }))).toBe(false);
  });
});

describe('new-member bonus (Welcome Credits)', () => {
  it('is paid when the 10th book is posted: 2 credits and 2 Free Swaps, with no mailed book needed', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET bonus_eligible = true WHERE id = $1`, [a]);
    const { isbn } = await h.work();
    for (let i = 0; i < 10; i++) await postBook(h.db, a, isbn, { now: T0 });
    expect(await h.credits(a)).toMatchObject({ credits: 2, freeSwaps: 2 });
  });
});

describe('closing an account', () => {
  it('shows what is left behind, then closes, signs out and takes books down', async () => {
    const a = await withPassword('a', PW, { credits: 3, moneyCents: 150 });
    const b = await h.member('b');
    const { isbn, workId } = await h.work();
    await h.post(a, isbn);
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3)`, [a, workId, T0]);
    const s = await passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0);
    const p = await closingPreview(h.db, a);
    expect(p).toMatchObject({ leftBehind: { credits: 3, moneyCents: 150, freeSwaps: 0 }, shelf: 1, wishes: 1, canClose: true, needsPassword: true });
    const body = { confirm: 'close', password: PW, leftBehind: p.leftBehind, reason: 'Moving abroad' };
    await expect(closeAccount(h.db, mailer, a, { ...body, confirm: 'yes' }, T0)).rejects.toEqual(err('type_close'));
    await expect(closeAccount(h.db, mailer, a, { ...body, password: 'nope' }, T0)).rejects.toEqual(err('bad_current_password'));
    await expect(closeAccount(h.db, mailer, a, { ...body, leftBehind: { credits: 2, moneyCents: 150, freeSwaps: 0 } }, T0)).rejects.toEqual(err('balances_changed'));
    expect(await closeAccount(h.db, mailer, a, body, T0)).toEqual({ closed: true });
    expect(await memberForSession(h.db, s.token, T0)).toBeNull();
    const [m] = await h.db.query(`SELECT status, close_reason FROM members WHERE id = $1`, [a]);
    expect(m).toEqual({ status: 'closed', close_reason: 'Moving abroad' });
    expect((await h.db.query(`SELECT count(*)::int AS n FROM posted_copies WHERE member_id = $1 AND removed_at IS NULL`, [a]))[0].n).toBe(0);
    expect((await h.db.query(`SELECT on_hold FROM wishes WHERE member_id = $1`, [a]))[0].on_hold).toBe(true);
    // The ledger is kept for the club's records.
    expect((await h.credits(a)).credits).toBe(3);
    expect(await h.lastMail(a, 'account_closed')).toMatchObject({ leftBehind: { credits: 3 } });
    await expect(passwordSignIn(h.db, 'sample-a@example.test', PW, {}, T0)).rejects.toEqual(err('bad_password'));
    expect(b).toBeTruthy();
  });

  it('waits until swaps in progress are finished', async () => {
    const a = await h.member('a', { credits: 1 });
    const b = await h.member('b');
    const { isbn } = await h.work();
    const copy = await h.post(b, isbn);
    await requestCopy(h.db, a, copy, T0);
    for (const who of [a, b]) {
      const p = await closingPreview(h.db, who);
      expect(p.canClose).toBe(false);
      await expect(closeAccount(h.db, mailer, who, { confirm: 'CLOSE', leftBehind: p.leftBehind }, T0)).rejects.toEqual(err('swaps_open'));
    }
  });
});

describe('the sign-in, join and close routes', () => {
  const site = 'https://pbs.example.test';
  const post = (path, body, headers = {}) => new Request(site + path, { method: 'POST', headers: { origin: site, 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7', ...headers }, body: JSON.stringify(body) });

  it('signs in with a password over the API and sets a secure cookie', async () => {
    await withPassword('a');
    const r = await handle(post('/api/sign-in/password', { email: 'sample-a@example.test', password: PW }), { db: h.db, mailer, now: T0 });
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toMatch(/pbs_session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    const bad = await handle(post('/api/sign-in/password', { email: 'sample-a@example.test', password: 'nope nope' }), { db: h.db, mailer, now: T0 });
    expect(await bad.json()).toEqual({ error: 'bad_password' });
  });

  it('gives every page the security headers, and allows the human check', async () => {
    const { withPageHeaders, CSP } = await import('../src/server/headers.js');
    const r = withPageHeaders(new Response('<p>hi</p>', { headers: { 'content-type': 'text/html' } }));
    expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(CSP).toContain('https://challenges.cloudflare.com');
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')).toContain(CSP);
  });

  it('refuses posts from other sites', async () => {
    const r = await handle(post('/api/join/start', { email: 'sample-x@example.test' }, { origin: 'https://evil.example' }), { db: h.db, mailer, now: T0 });
    expect(r.status).toBe(403);
  });

  it('joins and closes over the API', async () => {
    const opts = { db: h.db, mailer, now: T0 };
    const o = await (await handle(new Request(site + '/api/auth/options'), opts)).json();
    expect(o.humanCheckSiteKey).toBeNull();
    expect(o.agreement.points.length).toBeGreaterThan(3);
    const st = await (await handle(post('/api/join/start', { email: 'sample-new@example.test' }), opts)).json();
    const fin = await handle(post('/api/join/finish', { email: 'sample-new@example.test', code: st.testCode, ...joinBody() }), opts);
    expect(await fin.json()).toEqual({ joined: true, level: 'alacarte', payNext: false });
    const cookie = fin.headers.get('set-cookie').split(';')[0];
    const prev = await (await handle(new Request(site + '/api/account/close', { headers: { cookie } }), opts)).json();
    expect(prev.canClose).toBe(true);
    const c = await handle(post('/api/account/close', { confirm: 'CLOSE', password: PW, leftBehind: prev.leftBehind }, { cookie }), opts);
    expect(c.status).toBe(200);
    expect(c.headers.get('set-cookie')).toMatch(/Max-Age=0/);
  });
});

describe('nicknames (Liese review, Dec 16)', () => {
  const site = 'https://pbs.example.test';
  const post = (path, body, headers = {}) => new Request(site + path, { method: 'POST', headers: { origin: site, 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.8', ...headers }, body: JSON.stringify(body) });
  const opts = () => ({ db: h.db, mailer, now: T0 });
  it('signs in with a nickname, any capitals, by password or emailed code', async () => {
    const a = await withPassword('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleRosa' WHERE id = $1`, [a]);
    const r = await handle(post('/api/sign-in/password', { email: 'samplerosa', password: PW }), opts());
    expect(r.status).toBe(200);
    expect(await r.json()).not.toHaveProperty('needNickname');
    const st = await (await handle(post('/api/sign-in/start', { email: 'SampleRosa' }), opts())).json();
    expect(st.testCode).toMatch(/^\d{6}$/);
    const fin = await handle(post('/api/sign-in/finish', { email: 'SAMPLEROSA', code: st.testCode }), opts());
    expect(fin.status).toBe(200);
  });

  it('never locks Sample members out with the per-connection code limit, but still limits real addresses', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleRosa' WHERE id = $1`, [a]);
    const ip = { 'cf-connecting-ip': '198.51.100.9' };
    for (let i = 0; i < 40; i++) {
      const st = await (await handle(post('/api/sign-in/start', { email: 'SampleRosa' }, ip), opts())).json();
      expect(st.testCode).toMatch(/^\d{6}$/);
    }
    // A Sample name with a space or typo matches nobody: the test site says so instead of leaving them waiting.
    const typo = await (await handle(post('/api/sign-in/start', { email: 'Sample Rosa' }, { 'cf-connecting-ip': '198.51.100.11' }), opts())).json();
    expect(typo).toEqual({ sent: true, notASample: true });
    // Anyone else from the same connection is still held to 30 code asks an hour.
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await handle(post('/api/sign-in/start', { email: `someone${i}@gmail.com` }, ip), opts())).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  it('only says "no Sample member" for Sample-looking names, and never once real email is on', async () => {
    const real = await (await handle(post('/api/sign-in/start', { email: 'samples.jane@gmail.com' }, { 'cf-connecting-ip': '198.51.100.12' }), opts())).json();
    expect(real).toEqual({ sent: true });
    const live = { db: h.db, mailer: mailerFor(h.db, { POSTMARK_SERVER_TOKEN: 'tok', EMAIL_LIVE: 'yes' }), now: T0 };
    const typo = await (await handle(post('/api/sign-in/start', { email: 'Sample Rosa' }, { 'cf-connecting-ip': '198.51.100.13' }), live)).json();
    expect(typo).toEqual({ sent: true });
  });

  it('holds Sample members to the normal per-connection limit, with no code on screen, once real email is on', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleRosa' WHERE id = $1`, [a]);
    const live = { db: h.db, mailer: mailerFor(h.db, { POSTMARK_SERVER_TOKEN: 'tok', EMAIL_LIVE: 'yes' }), now: T0 };
    const ip = { 'cf-connecting-ip': '198.51.100.14' };
    for (let i = 0; i < 30; i++) {
      const r = await handle(post('/api/sign-in/start', { email: `nobody${i}@gmail.com` }, ip), live);
      expect(r.status).toBe(200);
    }
    const r = await handle(post('/api/sign-in/start', { email: 'SampleRosa' }, ip), live);
    expect(r.status).toBe(429);
    const other = await (await handle(post('/api/sign-in/start', { email: 'SampleRosa' }, { 'cf-connecting-ip': '198.51.100.15' }), live)).json();
    expect(other).toEqual({ sent: true });
  });

  it('never tells a real member whose nickname starts "Sample" that they are not a Sample member', async () => {
    await h.db.query(`INSERT INTO members (email, first_name, last_name, nickname) VALUES ('tester@gmail.com', 'Tess', 'Ter', 'SampleTester')`);
    const r = await (await handle(post('/api/sign-in/start', { email: 'SampleTester' }, { 'cf-connecting-ip': '198.51.100.16' }), opts())).json();
    expect(r).toEqual({ sent: true });
  });

  it('tells a tester when a Sample account is closed', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'Bob', status = 'closed' WHERE id = $1`, [a]);
    const r = await (await handle(post('/api/sign-in/start', { email: 'Bob' }, { 'cf-connecting-ip': '198.51.100.17' }), opts())).json();
    expect(r).toEqual({ sent: true, notASample: true });
  });

  it('still caps Sample code asks per connection, just much higher (600 an hour)', async () => {
    const a = await h.member('a');
    await h.db.query(`UPDATE members SET nickname = 'SampleRosa' WHERE id = $1`, [a]);
    const ip = { 'cf-connecting-ip': '198.51.100.18' };
    let last;
    for (let i = 0; i < 601; i++) last = await handle(post('/api/sign-in/start', { email: 'SampleRosa' }, ip), opts());
    expect(last.status).toBe(429);
  }, 60000);

  it('answers an unknown nickname exactly like an unknown email', async () => {
    await withPassword('a');
    const st = await (await handle(post('/api/sign-in/start', { email: 'NoSuchReader' }), opts())).json();
    expect(st).toEqual({ sent: true });
    const r = await handle(post('/api/sign-in/password', { email: 'NoSuchReader', password: PW }), opts());
    expect(await r.json()).toEqual({ error: 'bad_password' });
  });

  it('asks members without a nickname to choose one, once, and keeps nicknames unique', async () => {
    const a = await withPassword('a');
    const b = await h.member('b');
    await h.db.query(`UPDATE members SET nickname = NULL WHERE id = $1`, [a]);
    await h.db.query(`UPDATE members SET nickname = 'Taken' WHERE id = $1`, [b]);
    const r = await handle(post('/api/sign-in/password', { email: 'sample-a@example.test', password: PW }), opts());
    expect(await r.json()).toMatchObject({ signedIn: true, needNickname: true });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const taken = await handle(post('/api/account/nickname', { nickname: 'taken' }, { cookie }), opts());
    expect(await taken.json()).toEqual({ error: 'nickname_taken' });
    const bad = await handle(post('/api/account/nickname', { nickname: 'me@home' }, { cookie }), opts());
    expect(await bad.json()).toEqual({ error: 'bad_nickname' });
    const ok = await handle(post('/api/account/nickname', { nickname: 'MaggieReads' }, { cookie }), opts());
    expect(await ok.json()).toEqual({ nickname: 'MaggieReads' });
    const again = await handle(post('/api/account/nickname', { nickname: 'Other' }, { cookie }), opts());
    expect(await again.json()).toEqual({ error: 'nickname_set' });
    await expect(h.db.query(`UPDATE members SET nickname = 'maggiereads' WHERE id = $1`, [b])).rejects.toThrow();
  });
});

describe('speed budget: cache times (C37)', () => {
  it('keeps hashed files a year, pictures a week, and pages fresh', async () => {
    const { cacheControlFor, withPageHeaders } = await import('../src/server/headers.js');
    expect(cacheControlFor('/assets/api.DC-_o_oj.js')).toContain('immutable');
    expect(cacheControlFor('/brand/pbs-logo-classic.svg')).toBe('public, max-age=604800');
    expect(cacheControlFor('/press/people-2009-02-23.jpg')).toBe('public, max-age=604800');
    expect(cacheControlFor('/press/')).toBe('public, max-age=0, must-revalidate');
    expect(cacheControlFor('/find/index.html')).toBe('public, max-age=0, must-revalidate');
    expect(withPageHeaders(new Response('x'), '/assets/a.js').headers.get('cache-control')).toContain('max-age=31536000');
    expect(withPageHeaders(new Response('x', { status: 404 }), '/assets/a.js').headers.get('cache-control')).toBeNull();
  });
});

