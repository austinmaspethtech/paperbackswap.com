import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { handle } from '../src/server/api.js';
import { outboxMailer } from '../src/server/mail.js';
import { setReadOnly, readOnlyState } from '../src/server/read-only.js';

const B = 'https://pbs.test';
let h;
beforeEach(async () => { h = await freshDb(); });
const call = (path, { method = 'GET', body } = {}, env = {}) => handle(new Request(B + path, {
  method, headers: method === 'POST' ? { origin: B, 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
}), { db: h.db, mailer: outboxMailer(h.db), env, fetch: async () => new Response('{}', { status: 404 }) });

describe('read-only mode', () => {
  it('is off by default and says so', async () => {
    expect(await (await call('/api/site')).json()).toEqual({ on: false });
  });

  it('pauses every change except signing in, with a message for the banner', async () => {
    const staff = await h.member('staff');
    await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
    await setReadOnly(h.db, staff, true, 'Sample: moving day.');
    expect(await readOnlyState(h.db)).toMatchObject({ on: true, message: 'Sample: moving day.' });
    expect(await (await call('/api/site')).json()).toMatchObject({ on: true, message: 'Sample: moving day.' });
    const r = await call('/api/sign-in/start', { method: 'POST', body: { email: 'sample-staff@example.test' } });
    expect(r.status).not.toBe(503);
    const blocked = await call('/api/help/ask', { method: 'POST', body: { subject: 'Hello there', body: 'Hi' } });
    expect(blocked.status).toBe(503);
    expect(await blocked.json()).toEqual({ error: 'read_only' });
    await setReadOnly(h.db, staff, false);
    expect((await readOnlyState(h.db)).on).toBe(false);
    const log = await h.db.query(`SELECT action FROM staff_actions ORDER BY id`);
    expect(log.map((x) => x.action)).toEqual(['read_only_on', 'read_only_off']);
  });

  it('can be forced on with the READ_ONLY variable', async () => {
    const r = await call('/api/help/ask', { method: 'POST', body: {} }, { READ_ONLY: 'yes' });
    expect(r.status).toBe(503);
  });
});

describe('health check', () => {
  it('answers ok on a quiet club and flags stuck email', async () => {
    const ok = await (await call('/api/health')).json();
    expect(ok).toMatchObject({ ok: true, checks: { database: { ok: true }, email: { ok: true } } });
    const a = await h.member('a');
    await h.db.query(`INSERT INTO email_outbox (member_id, template, data, created_at) VALUES ($1, 'help_reply', '{}', now() - interval '2 hours')`, [a]);
    const r = await call('/api/health');
    expect(r.status).toBe(503);
    expect((await r.json()).checks.email).toEqual({ ok: false, stuckOverAnHour: 1 });
  });
});
