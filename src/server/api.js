// The /api routes. Runs inside the Cloudflare Worker (worker/index.js) and in tests with any db.
import { ClubError, num } from './db.js';
import { AUTH, startSignIn, finishSignIn, memberForSession, signOut } from './auth.js';
import { lookupBook, reviewsFor } from './metadata.js';
import { requestCopy, moveRequestTo, addWish, placeInLine, answerOffer, glance, bookStatus, orderByIsbn, workForIsbn } from './club.js';
import { toIsbn13 } from './metadata.js';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers } });

function cookieToken(req) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${AUTH.cookie}=([^;]+)`));
  return m ? m[1] : null;
}
const setCookie = (token, maxAge) => `${AUTH.cookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function body(req) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new ClubError('bad_request');
  try { return await req.json(); } catch { throw new ClubError('bad_request'); }
}

const isbnOr400 = (raw) => { const i = toIsbn13(raw); if (!i) throw new ClubError('bad_isbn'); return i; };

/** handle(request, { db, mailer, env, fetch, now }) -> Response */
export async function handle(req, { db, mailer, env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() }) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = req.method;
  try {
    if (method === 'POST') {
      // Cross-site form posts are refused: the browser's Origin must be this site.
      const origin = req.headers.get('origin');
      if (!origin || origin !== url.origin) throw new ClubError('bad_origin', 403);
    } else if (method !== 'GET') throw new ClubError('bad_request', 405);

    if (path === '/api/sign-in/start' && method === 'POST') return json(await startSignIn(db, mailer, (await body(req)).email, now));
    if (path === '/api/sign-in/finish' && method === 'POST') {
      const b = await body(req);
      const s = await finishSignIn(db, b.email, b.code, now);
      return json({ signedIn: true }, 200, { 'set-cookie': setCookie(s.token, s.maxAge) });
    }
    if (path === '/api/sign-out' && method === 'POST') {
      await signOut(db, cookieToken(req));
      return json({ signedOut: true }, 200, { 'set-cookie': setCookie('', 0) });
    }

    // Public: book details and member reviews. Cached for a day in browsers and Cloudflare.
    let b = path.match(/^\/api\/books\/([0-9Xx-]{10,17})$/);
    if (b && method === 'GET') {
      const info = await lookupBook(db, b[1], { fetch: fetchFn, env, now });
      if (info.error === 'bad_isbn') throw new ClubError('bad_isbn');
      return json(info, 200, info.error ? {} : { 'cache-control': 'public, max-age=86400' });
    }
    b = path.match(/^\/api\/works\/(\d+)\/reviews$/);
    if (b && method === 'GET') return json(await reviewsFor(db, num(b[1])), 200, { 'cache-control': 'public, max-age=300' });

    const me = await memberForSession(db, cookieToken(req), now);
    if (!me) throw new ClubError('sign_in', 401);
    let m;

    if (path === '/api/me' && method === 'GET') return json({ member: me, glance: await glance(db, me.id) });
    m = path.match(/^\/api\/books\/([0-9Xx-]{10,17})\/status$/);
    if (m && method === 'GET') return json(await bookStatus(db, me.id, isbnOr400(m[1])));
    m = path.match(/^\/api\/books\/([0-9Xx-]{10,17})\/order$/);
    if (m && method === 'POST') return json(await orderByIsbn(db, me.id, isbnOr400(m[1]), now));
    m = path.match(/^\/api\/books\/([0-9Xx-]{10,17})\/wish$/);
    if (m && method === 'POST') {
      const workId = await workForIsbn(db, isbnOr400(m[1]));
      if (!workId) throw new ClubError('not_found', 404);
      const r = await addWish(db, me.id, workId, now);
      return json({ ...r, place: await placeInLine(db, me.id, workId) });
    }
    if (path === '/api/wishes' && method === 'POST') return json(await addWish(db, me.id, num((await body(req)).workId), now));
    m = path.match(/^\/api\/wishes\/(\d+)\/place$/);
    if (m && method === 'GET') return json({ place: await placeInLine(db, me.id, num(m[1])) });
    if (path === '/api/requests' && method === 'POST') return json(await requestCopy(db, me.id, num((await body(req)).copyId), now));
    m = path.match(/^\/api\/requests\/(\d+)$/);
    if (m && method === 'POST') { const b = await body(req); return json(await moveRequestTo(db, me.id, num(m[1]), String(b.to), now, { tracking: b.tracking })); }
    m = path.match(/^\/api\/offers\/(\d+)$/);
    if (m && method === 'POST') return json(await answerOffer(db, me.id, num(m[1]), String((await body(req)).action), now));
    throw new ClubError('not_found', 404);
  } catch (e) {
    if (e instanceof ClubError) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: 'server' }, 500);
  }
}
