// Cloudflare Worker: /api/* runs here; every other path is the static site in dist/.
// DATABASE_URL is a Cloudflare secret that Austin sets. Without it the API says it isn't set up yet.
import { Pool } from '@neondatabase/serverless';
import pg from 'pg';
import { fromPool } from '../src/server/db.js';
import { sendInviteReminders } from '../src/server/tell-friend.js';
import { mailerFor, deliverOutbox, queueDigests, queueNudges, onceToday } from '../src/server/email.js';
import { ledgerCheck } from '../src/server/ledger-check.js';
import { readOnlyState } from '../src/server/read-only.js';
import { backfillBatch, serveCover } from '../src/server/backfill.js';
import { savedSearchAlerts } from '../src/server/browse.js';
import { searchEnginesOn, robotsTxt, sitemap, indexable } from '../src/server/search-engines.js';
import { membershipDaily } from '../src/server/kiosk.js';
import { isHookPath, handleHook } from '../src/server/hooks.js';
import { handle } from '../src/server/api.js';
import { sweep } from '../src/server/club.js';
import { sweepRateEvents } from '../src/server/human.js';
import { legacyRedirect } from '../src/server/redirects.js';
import { withPageHeaders } from '../src/server/headers.js';

// The database: through Cloudflare Hyperdrive (connection pooling and caching close to the database)
// when the HYPERDRIVE binding is set up (docs/environments.md), otherwise straight to Neon.
const hasDb = (env) => !!(env.HYPERDRIVE || env.DATABASE_URL);
function withDb(env, ctx, fn) {
  const pool = env.HYPERDRIVE ? new pg.Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 5 }) : new Pool({ connectionString: env.DATABASE_URL });
  const db = fromPool(pool);
  return fn(db).finally(() => ctx.waitUntil(pool.end()));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      const old = legacyRedirect(request.url);
      if (old) return Response.redirect(new URL(old.to, url.origin).toString(), old.status);
      if (url.pathname.startsWith('/covers/')) return serveCover(url.pathname, { env, ctx });
      // Search engines (launch list C33): closed everywhere until SEARCH_ENGINES = "on" on paperbackswap.com.
      const open = searchEnginesOn(env, url.hostname);
      if (url.pathname === '/robots.txt') return new Response(robotsTxt(open), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
      if (/^\/sitemap(-pages|-books-\d+)?\.xml$/.test(url.pathname)) {
        if (!open || !hasDb(env)) return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex' } });
        return withDb(env, ctx, async (db) => {
          const body = await sitemap(db, url.pathname);
          return body ? new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=86400' } }) : new Response('Not found', { status: 404 });
        });
      }
      const page = withPageHeaders(await env.ASSETS.fetch(request), url.pathname);
      if (!indexable(env, url)) return page;
      page.headers.delete('x-robots-tag');
      return new HTMLRewriter().on('meta[name="robots"]', { element: (el) => el.setAttribute('content', 'index, follow') }).transform(page);
    }
    if (!hasDb(env)) {
      return new Response(JSON.stringify({ error: 'not_set_up' }), { status: 503, headers: { 'content-type': 'application/json', 'x-robots-tag': 'noindex' } });
    }
    if (isHookPath(url.pathname)) return withDb(env, ctx, (db) => handleHook(request, { db, env }));
    return withDb(env, ctx, async (db) => {
      const res = await handle(request, { db, mailer: mailerFor(db, env), env });
      // With Postmark connected, send what this request queued (sign-in codes can't wait for the cron).
      // Also without Postmark, so the outbox shows each email as held rather than pending.
      if (request.method === 'POST') {
        try { await deliverOutbox(db, { env, limit: 10 }); } catch (e) { console.error('email delivery', e); }
      }
      return res;
    });
  },
  async scheduled(event, env, ctx) {
    if (!hasDb(env)) return;
    await withDb(env, ctx, async (db) => {
      const now = new Date();
      // While the club is read-only (moving house), deadlines stand still: no expiries or reminders.
      if ((await readOnlyState(db, env)).on) { await deliverOutbox(db, { env, limit: 200 }); return; }
      try { await sweep(db, now); await sweepRateEvents(db); } catch (e) { console.error('sweep', e); }
      try { await backfillBatch(db, { env, now }); } catch (e) { console.error('catalog back-fill', e); } // C20
      // Once a day, after 11:00 UTC (6 AM Eastern): renewals, wish trimming, reminders, the Daily Digest.
      if (now.getUTCHours() >= 11) {
        // Each job on its own: one failing must not stop the others or the email below.
        const jobs = [['membership', () => membershipDaily(db, now)], ['nudges', () => queueNudges(db, now)], ['digest', () => queueDigests(db, now)], ['friend_reminders', () => sendInviteReminders(db, now, env)], ['ledger_check', () => ledgerCheck(db, now)], ['saved_searches', () => savedSearchAlerts(db, now)]];
        for (const [name, fn] of jobs) { try { await onceToday(db, name, now, fn); } catch (e) { console.error(`daily job ${name}`, e); } }
      }
      await deliverOutbox(db, { env, limit: 200 });
    });
  },
};
