// Cloudflare Worker: /api/* runs here; every other path is the static site in dist/.
// DATABASE_URL is a Cloudflare secret that Austin sets. Without it the API says it isn't set up yet.
import { Pool } from '@neondatabase/serverless';
import { fromPool } from '../src/server/db.js';
import { mailerFor, deliverOutbox, queueDigests, queueNudges, onceToday } from '../src/server/email.js';
import { ledgerCheck } from '../src/server/ledger-check.js';
import { readOnlyState } from '../src/server/read-only.js';
import { membershipDaily } from '../src/server/kiosk.js';
import { isHookPath, handleHook } from '../src/server/hooks.js';
import { postmarkMode } from '../src/server/providers.js';
import { handle } from '../src/server/api.js';
import { sweep } from '../src/server/club.js';
import { sweepRateEvents } from '../src/server/human.js';
import { legacyRedirect } from '../src/server/redirects.js';
import { withPageHeaders } from '../src/server/headers.js';

function withDb(env, ctx, fn) {
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const db = fromPool(pool);
  return fn(db).finally(() => ctx.waitUntil(pool.end()));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      const old = legacyRedirect(request.url);
      if (old) return Response.redirect(new URL(old.to, url.origin).toString(), old.status);
      return withPageHeaders(await env.ASSETS.fetch(request));
    }
    if (!env.DATABASE_URL) {
      return new Response(JSON.stringify({ error: 'not_set_up' }), { status: 503, headers: { 'content-type': 'application/json', 'x-robots-tag': 'noindex' } });
    }
    if (isHookPath(url.pathname)) return withDb(env, ctx, (db) => handleHook(request, { db, env }));
    return withDb(env, ctx, async (db) => {
      const res = await handle(request, { db, mailer: mailerFor(db, env), env });
      // With Postmark connected, send what this request queued (sign-in codes can't wait for the cron).
      if (request.method === 'POST' && postmarkMode(env) !== 'outbox') {
        try { await deliverOutbox(db, { env, limit: 10 }); } catch (e) { console.error('email delivery', e); }
      }
      return res;
    });
  },
  async scheduled(event, env, ctx) {
    if (!env.DATABASE_URL) return;
    await withDb(env, ctx, async (db) => {
      const now = new Date();
      // While the club is read-only (moving house), deadlines stand still: no expiries or reminders.
      if ((await readOnlyState(db, env)).on) { await deliverOutbox(db, { env, limit: 200 }); return; }
      await sweep(db, now);
      await sweepRateEvents(db);
      // Once a day, after 11:00 UTC (6 AM Eastern): renewals, wish trimming, reminders, the Daily Digest.
      if (now.getUTCHours() >= 11) {
        await onceToday(db, 'membership', now, () => membershipDaily(db, now));
        await onceToday(db, 'nudges', now, () => queueNudges(db, now));
        await onceToday(db, 'digest', now, () => queueDigests(db, now));
        await onceToday(db, 'ledger_check', now, () => ledgerCheck(db, now));
      }
      await deliverOutbox(db, { env, limit: 200 });
    });
  },
};
