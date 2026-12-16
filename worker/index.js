// Cloudflare Worker: /api/* runs here; every other path is the static site in dist/.
// DATABASE_URL is a Cloudflare secret that Austin sets. Without it the API says it isn't set up yet.
import { Pool } from '@neondatabase/serverless';
import { fromPool } from '../src/server/db.js';
import { outboxMailer } from '../src/server/mail.js';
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
    return withDb(env, ctx, (db) => handle(request, { db, mailer: outboxMailer(db), env }));
  },
  async scheduled(_event, env, ctx) {
    if (env.DATABASE_URL) await withDb(env, ctx, async (db) => { await sweep(db); await sweepRateEvents(db); });
  },
};
