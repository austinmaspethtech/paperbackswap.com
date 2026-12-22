// The /api routes. Runs inside the Cloudflare Worker (worker/index.js) and in tests with any db.
// Each route says who may use it: anyone ('public'), a signed-in member, or staff.
import { ClubError, num } from './db.js';
import { recentChecks } from './ledger-check.js';
import { homeSections } from './home.js';
import * as ed from './editions.js';
import * as fr from './friends.js';
import * as imp from './import-list.js';
import * as browse from './browse.js';
import { health } from './health.js';
import { readOnlyState, setReadOnly, ALLOWED as ALLOWED_READ_ONLY } from './read-only.js';
import { AUTH, startSignIn, finishSignIn, memberForSession, signOut, passwordSignIn, startReset, finishReset, changePassword, passwordState, loginEmail, UNKNOWN_NICKNAME } from './auth.js';
import { startJoin, finishJoin, AGREEMENT } from './join.js';
import { closingPreview, closeAccount } from './closing.js';
import { LIMITS, limit, humanCheckOn } from './human.js';
import { lookupBook, reviewsFor, toIsbn13 } from './metadata.js';
import { requestCopy, moveRequestTo, addWish, placeInLine, answerOffer, glance, bookStatus, orderByIsbn, addableCopies, addToRequest, senderCancelAtAsk, workForIsbn, membershipOf, arrivedLate, viewAddress, assertSenderMaySee } from './club.js';
import { myRequests, myWishes, changeWish, myShelf, postBook, postWithoutIsbn, setCopyNote, removeFromShelf } from './member.js';
import { forums, topics, topic, newTopic, reply, askTeam, myQuestions } from './community.js';
import * as admin from './admin.js';
import { searchBooks } from './search.js';
import * as tellFriend from './tell-friend.js';
import * as svc from './services.js';
import * as acct from './account.js';
import { resetSampleSwaps } from './sample-swaps.js';
import * as kids from './kids.js';
import * as newMembers from './new-members.js';
import * as wishCheck from './wish-check.js';
import * as msg from './messages.js';
import { KIOSK_ROUTES } from './kiosk-routes.js';
import * as rw from './rewards.js';
import * as fun from './community-fun.js';
import * as feel from './feeling.js';
import * as life from './club-life.js';
import * as tools from './staff-tools.js';
import { SPOTLIGHTS } from '../lib/rewards.js';

// Every API answer: never indexed, never cached unless a route says so, never sniffed or framed.
export const API_HEADERS = {
  'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex',
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...API_HEADERS, ...headers } });

function cookieToken(req) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${AUTH.cookie}=([^;]+)`));
  return m ? m[1] : null;
}
const setCookie = (token, maxAge) => `${AUTH.cookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function readBody(req) {
  const type = req.headers.get('content-type') || '';
  if (!type) { const t = await req.text(); if (!t) return {}; throw new ClubError('bad_request'); }
  if (!type.startsWith('application/json')) throw new ClubError('bad_request');
  try { return (await req.json()) || {}; } catch { throw new ClubError('bad_request'); }
}

// Welcome back writes a Stamp date and maybe a credit, so it waits while the site is read-only.
const welcomeIfOpen = async (c, memberId) => ((await readOnlyState(c.db, c.env)).on ? null : fun.welcomeBack(c.db, memberId, c.now));
// After any sign-in: the welcome-back gift (imported members), and whether they still need to choose a nickname.
const afterSignIn = async (c, memberId) => {
  const readOnly = (await readOnlyState(c.db, c.env)).on;
  const w = readOnly ? null : await fun.welcomeBack(c.db, memberId, c.now);
  if (readOnly) return {};
  const [m] = await c.db.query(`SELECT nickname FROM members WHERE id = $1`, [memberId]);
  return { ...w, ...(m && !m.nickname ? { needNickname: true } : {}) };
};

const isbnOr400 = (raw) => { const i = toIsbn13(raw); if (!i) throw new ClubError('bad_isbn'); return i; };
const ISBN = '([0-9Xx-]{10,17})';
const ID = '(\\d{1,15})';

// [method, path pattern, who, handler(c)] — c has db, now, me, m (match), body (parsed JSON), env, fetch, mailer, req
const ROUTES = [
  // Sign-in
  ['GET', '/api/auth/options', 'public', async (c) => json({ humanCheckSiteKey: humanCheckOn(c.env) ? c.env.TURNSTILE_SITE_KEY : null, agreement: AGREEMENT })],
  ['POST', '/api/sign-in/start', 'public', async (c) => {
    const addr = await loginEmail(c.db, c.body.email);
    // Test mode: Sample members (@example.test, never real people) have their own, much higher per-connection
    // limit, so a day of testing from one computer can't lock testers out. Real addresses keep the normal one.
    const testMode = c.mailer.mode === 'test-outbox';
    if (testMode && addr.endsWith('@example.test')) await limit(c.db, 'code:ip:sample', c.ip, LIMITS.sampleCodePerIp, c.now);
    else await limit(c.db, 'code:ip', c.ip, LIMITS.codePerIp, c.now);
    const out = await startSignIn(c.db, c.mailer, addr, c.now);
    // Test mode only: someone clearly reaching for a Sample member ("Sample Rosa", a typo, a closed Sample
    // account) got no code. Say so instead of leaving them waiting. Never sent once real email is on.
    // Decided from the resolved address, so a real member whose nickname starts "Sample" is never told this.
    const typedSample = addr === UNKNOWN_NICKNAME && /^sample/i.test(String(c.body.email || '').trim());
    if (testMode && !out.testCode && (addr.endsWith('@example.test') || typedSample)) out.notASample = true;
    return json(out);
  }],
  ['POST', '/api/sign-in/password', 'public', async (c) => {
    const s = await passwordSignIn(c.db, await loginEmail(c.db, c.body.email), c.body.password, { env: c.env, ip: c.ip, fetch: c.fetch, humanToken: c.body.humanToken }, c.now);
    return json({ signedIn: true, ...(await afterSignIn(c, s.memberId)) }, 200, { 'set-cookie': setCookie(s.token, s.maxAge) });
  }],
  ['POST', '/api/password/forgot', 'public', async (c) => {
    await limit(c.db, 'code:ip', c.ip, LIMITS.codePerIp, c.now);
    return json(await startReset(c.db, c.mailer, await loginEmail(c.db, c.body.email), c.now));
  }],
  ['POST', '/api/password/reset', 'public', async (c) => {
    const s = await finishReset(c.db, c.mailer, await loginEmail(c.db, c.body.email), c.body.code, c.body.password, c.now);
    return json({ signedIn: true, ...(await afterSignIn(c, s.memberId)) }, 200, { 'set-cookie': setCookie(s.token, s.maxAge) });
  }],
  ['POST', '/api/account/nickname', 'member', async (c) => json(await acct.chooseNickname(c.db, c.me.id, c.body.nickname))],
  ['GET', '/api/account/password', 'member', async (c) => json(await passwordState(c.db, c.me.id))],
  ['POST', '/api/account/password', 'member', async (c) => json(await changePassword(c.db, c.mailer, c.me.id, c.body.current, c.body.password, cookieToken(c.req), c.now))],
  // Joining
  ['POST', '/api/join/start', 'public', async (c) => json(await startJoin(c.db, c.mailer, c.body.email, { env: c.env, ip: c.ip, fetch: c.fetch, humanToken: c.body.humanToken }, c.now))],
  ['POST', '/api/join/finish', 'public', async (c) => {
    const s = await finishJoin(c.db, c.mailer, c.body.email, c.body.code, c.body, c.now, { ip: c.ip });
    return json({ joined: true, level: s.level, payNext: s.payNext }, 200, { 'set-cookie': setCookie(s.token, s.maxAge) });
  }],
  // Closing an account
  ['GET', '/api/account/close', 'member', async (c) => json(await closingPreview(c.db, c.me.id))],
  ['POST', '/api/account/close', 'member', async (c) => {
    const out = await closeAccount(c.db, c.mailer, c.me.id, c.body, c.now);
    return json(out, 200, { 'set-cookie': setCookie('', 0) });
  }],
  ['POST', '/api/sign-in/finish', 'public', async (c) => {
    const s = await finishSignIn(c.db, await loginEmail(c.db, c.body.email), c.body.code, c.now);
    return json({ signedIn: true, ...(await afterSignIn(c, s.memberId)) }, 200, { 'set-cookie': setCookie(s.token, s.maxAge) });
  }],
  ['POST', '/api/sign-out', 'public', async (c) => { await signOut(c.db, cookieToken(c.req)); return json({ signedOut: true }, 200, { 'set-cookie': setCookie('', 0) }); }],

  // Books (public)
  ['GET', `/api/books/${ISBN}`, 'public', async (c) => {
    const info = await lookupBook(c.db, c.m[1], { fetch: c.fetch, env: c.env, now: c.now });
    if (info.error === 'bad_isbn') throw new ClubError('bad_isbn');
    return json(info, 200, info.error ? {} : { 'cache-control': 'public, max-age=3600' });
  }],
  ['GET', `/api/books/${ISBN}/status`, 'public', async (c) => json(await bookStatus(c.db, c.me?.id ?? null, isbnOr400(c.m[1])))],
  ['GET', `/api/books/${ISBN}/more`, 'public', async (c) => json(await ed.bookExtras(c.db, isbnOr400(c.m[1]), c.me?.id ?? null))],
  ['GET', '/api/most-traveled', 'public', async (c) => json(await ed.mostTraveled(c.db, c.url.searchParams.get('limit')), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', `/api/copies/${ID}/journey`, 'public', async (c) => json(await ed.journey(c.db, num(c.m[1])))],
  ['GET', `/api/works/${ID}/reviews`, 'public', async (c) => json(await reviewsFor(c.db, num(c.m[1])), 200, { 'cache-control': 'private, no-cache' })],

  ['GET', '/api/search', 'public', async (c) => json(await searchBooks(c.db, c.url.searchParams.get('q'), { available: c.url.searchParams.get('available') === '1', limit: c.url.searchParams.get('limit'), notGenre: c.url.searchParams.get('notgenre'), publisher: c.url.searchParams.get('publisher'), pubMode: c.url.searchParams.get('pubmode') || 'includes', format: ['paperback', 'hardcover', 'audio_cd', 'other'].includes(c.url.searchParams.get('format')) ? c.url.searchParams.get('format') : null }), 200, { 'cache-control': 'public, max-age=60' })],

  // Community and Help (reading is public)
  ['GET', '/api/forums', 'public', async (c) => json(await forums(c.db))],
  ['GET', '/api/forums/([a-z][a-z-]{1,30})', 'public', async (c) => json(await topics(c.db, c.m[1], 50, !!c.me))],
  ['GET', `/api/topics/${ID}`, 'public', async (c) => {
    const t = await topic(c.db, num(c.m[1]), c.me?.id ?? null);
    if (c.me) t.watching = await fr.sawTopic(c.db, c.me.id, num(c.m[1]), c.now);
    const ids = t.posts.map((p) => p.id);
    const [reactions, photos, labels, canModerate] = await Promise.all([fun.reactionsFor(c.db, 'post', ids, c.me?.id ?? null), fun.photosForPosts(c.db, ids, c.me),
      tools.labelsFor(c.db, t.posts.map((p) => p.memberId)), tools.canModerateTopic(c.db, c.me?.id, t.id)]);
    return json({ ...t, canModerate, posts: t.posts.map(({ memberId, ...p }) => ({ ...p, labels: labels[memberId] || [], reactions: reactions[p.id] || { counts: {}, mine: [] }, photos: photos[p.id] || [] })) });
  }],
  ['GET', '/api/forum-search', 'public', async (c) => json(await msg.searchForums(c.db, c.url.searchParams.get('q'), !!c.me))],
  ['POST', `/api/posts/${ID}/edit`, 'member', async (c) => json(await msg.editPost(c.db, c.me.id, num(c.m[1]), c.body.body, c.now))],
  ['POST', `/api/posts/${ID}/remove`, 'member', async (c) => json(await msg.removeOwnPost(c.db, c.me.id, num(c.m[1])))],
  ['POST', '/api/forums/([a-z][a-z-]{1,30})', 'member', async (c) => json(await newTopic(c.db, c.me.id, c.m[1], c.body.title, c.body.body, c.now).then(async (t) => { await fr.watchTopic(c.db, c.me.id, t.topicId, true, c.now); return t; }))],
  ['POST', `/api/topics/${ID}`, 'member', async (c) => {
    const r = await reply(c.db, c.me.id, num(c.m[1]), c.body.body, c.now);
    await fr.notifyWatchers(c.db, num(c.m[1]), c.me.id, c.now);
    return json(r);
  }],
  ['POST', `/api/topics/${ID}/watch`, 'member', async (c) => json(await fr.watchTopic(c.db, c.me.id, num(c.m[1]), c.body?.on !== false, c.now))],
  ['GET', '/api/watched-topics', 'member', async (c) => json(await fr.watchedTopics(c.db, c.me.id))],
  ['GET', '/api/friends', 'member', async (c) => json(await fr.myFriends(c.db, c.me.id, c.now))],
  ['POST', '/api/friends', 'member', async (c) => json(c.body?.on === false ? await fr.removeFriend(c.db, c.me.id, c.body.nickname) : await fr.addFriend(c.db, c.me.id, c.body?.nickname))],
  ['GET', '/api/members/([A-Za-z0-9 ._%-]{2,90})/page', 'public', async (c) => json(await fr.memberPage(c.db, decodeURIComponent(c.m[1]), c.me?.id ?? null, c.now), 200, { 'cache-control': 'private, no-cache' })],
  ['POST', '/api/account/profile', 'member', async (c) => json(await fr.setProfilePublic(c.db, c.me.id, c.body?.on === true))],
  ['GET', '/api/help/mine', 'member', async (c) => json(await myQuestions(c.db, c.me.id))],
  ['POST', '/api/help/ask', 'public', async (c) => json(await askTeam(c.db, c.me?.id || null, c.body, c.now))],

  // The member's own things
  ['GET', '/api/me', 'member', async (c) => {
    const [x] = await c.db.query(`SELECT joined_on, vacation_hold FROM members WHERE id = $1`, [c.me.id]);
    const member = { ...c.me, level: await membershipOf(c.db, c.me.id, c.now), joinedOn: x?.joined_on ? new Date(x.joined_on).toISOString().slice(0, 10) : null, vacation: !!x?.vacation_hold };
    return json({ member, glance: await glance(c.db, c.me.id) });
  }],

  ['POST', `/api/books/${ISBN}/order`, 'member', async (c) => json(await orderByIsbn(c.db, c.me.id, isbnOr400(c.m[1]), c.now, { note: c.body?.note }))],
  ['POST', `/api/books/${ISBN}/wish`, 'member', async (c) => json(await svc.wishByIsbn(c.db, c.me.id, c.m[1], { fetch: c.fetch, env: c.env }, c.now))],
  ['POST', `/api/works/${ID}/wish-formats`, 'member', async (c) => json(await ed.setWishFormats(c.db, c.me.id, num(c.m[1]), c.body.formats ?? null))],
  ['POST', `/api/requests/${ID}/address`, 'member', async (c) => json(await viewAddress(c.db, c.me.id, num(c.m[1]), c.now))],
  ['GET', '/api/requests', 'member', async (c) => json(await myRequests(c.db, c.me.id))],
  ['GET', `/api/requests/${ID}/addable`, 'member', async (c) => json(await addableCopies(c.db, c.me.id, num(c.m[1]), c.now))],
  ['POST', `/api/requests/${ID}/add`, 'member', async (c) => { if (!c.body?.copyId) throw new ClubError('bad_request'); return json(await addToRequest(c.db, c.me.id, num(c.m[1]), num(c.body.copyId), c.now)); }],
  ['POST', `/api/requests/${ID}/requester-asked-cancel`, 'member', async (c) => json(await senderCancelAtAsk(c.db, c.me.id, num(c.m[1]), c.now))],
  ['POST', '/api/requests', 'member', async (c) => json(await requestCopy(c.db, c.me.id, num(c.body.copyId), c.now, null, { note: c.body?.note }))],
  ['POST', `/api/requests/${ID}`, 'member', async (c) => { await assertSenderMaySee(c.db, c.me.id, num(c.m[1]), c.now); return json(await moveRequestTo(c.db, c.me.id, num(c.m[1]), String(c.body.to), c.now, { tracking: c.body.tracking, problem: c.body.problem, details: c.body.details, note: c.body.note, greatJob: c.body.greatJob })); }],
  ['POST', `/api/requests/${ID}/arrived`, 'member', async (c) => json(await arrivedLate(c.db, c.me.id, num(c.m[1]), c.now, { problem: c.body.problem || null, details: c.body.details, greatJob: c.body.greatJob }))],
  ['POST', '/api/tell-a-friend', 'member', async (c) => json(await tellFriend.inviteFriend(c.db, c.me.id, c.body, c.now, c.env))],
  ['GET', '/api/wishes', 'member', async (c) => json(await myWishes(c.db, c.me.id, c.now))],
  ['POST', '/api/wishes', 'member', async (c) => json(await addWish(c.db, c.me.id, num(c.body.workId), c.now))],
  ['POST', `/api/wishes/${ID}`, 'member', async (c) => json(await changeWish(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['POST', `/api/offers/${ID}`, 'member', async (c) => json(await answerOffer(c.db, c.me.id, num(c.m[1]), String(c.body.action), c.now))],
  ['GET', '/api/bookshelf', 'member', async (c) => json(await myShelf(c.db, c.me.id))],
  ['POST', '/api/bookshelf', 'member', async (c) => {
    // Welcome Credits are checked inside postBook (and when a mailed book arrives): src/server/rewards.js.
    return json(await postBook(c.db, c.me.id, c.body.isbn, { note: c.body.note, format: c.body.format || 'paperback', lookup: { fetch: c.fetch, env: c.env }, now: c.now }));
  }],
  ['POST', '/api/bookshelf/no-isbn', 'member', async (c) => json(await postWithoutIsbn(c.db, c.me.id, { title: c.body.title, author: c.body.author, format: c.body.format || 'paperback', note: c.body.note, now: c.now }))],
  ['POST', `/api/bookshelf/${ID}/note`, 'member', async (c) => json(await setCopyNote(c.db, c.me.id, num(c.m[1]), c.body.note))],
  ['POST', '/api/account/instant-credit', 'member', async (c) => json(await acct.setInstantCredit(c.db, c.me.id, c.body?.on === true))],
  ['POST', '/api/account/shelf-hold', 'member', async (c) => json(await acct.setShelfHold(c.db, c.me.id, c.body.on === true, c.now))],
  ['POST', `/api/bookshelf/${ID}/remove`, 'member', async (c) => json(await removeFromShelf(c.db, c.me.id, num(c.m[1]), c.now))],

  // Club Wish List (public), services, Box-O-Books, Book Journal, Market
  // Library-sale helper: does anyone wish for these books? And the Unique Wishes list.
  ['POST', '/api/wish-check', 'member', async (c) => json(await wishCheck.checkIsbns(c.db, c.body.isbns))],
  ['GET', '/api/unique-wishes', 'public', async (c) => json(await wishCheck.uniqueWishes(c.db, { page: c.url.searchParams.get('page') }), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/club-wish-list', 'public', async (c) => json(await svc.clubWishList(c.db), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/services', 'member', async (c) => json(await svc.myServices(c.db, c.me.id, c.now))],
  ['GET', '/api/boxes', 'member', async (c) => json({ listings: await svc.boxListings(c.db, c.me.id), trades: await svc.myBoxTrades(c.db, c.me.id), services: await svc.myServices(c.db, c.me.id, c.now) })],
  ['POST', '/api/boxes', 'member', async (c) => json(await svc.listBox(c.db, c.me.id, c.body, c.now))],
  ['POST', `/api/boxes/${ID}/offer`, 'member', async (c) => json(await svc.offerBox(c.db, c.me.id, num(c.m[1]), c.body.offer, c.now))],
  ['POST', `/api/boxes/${ID}/withdraw`, 'member', async (c) => json(await svc.withdrawListing(c.db, c.me.id, num(c.m[1])))],
  ['POST', `/api/box-trades/${ID}`, 'member', async (c) => json(await svc.boxTradeStep(c.db, c.me.id, num(c.m[1]), String(c.body.step), c.body, c.now))],
  ['GET', '/api/journal', 'member', async (c) => json(await svc.journal(c.db, c.me.id, c.now))],
  ['POST', '/api/journal', 'member', async (c) => json(await svc.addJournalEntry(c.db, c.me.id, c.body, { fetch: c.fetch, env: c.env }, c.now))],
  ['POST', `/api/journal/${ID}`, 'member', async (c) => json(await svc.updateJournalEntry(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['POST', `/api/journal/${ID}/remove`, 'member', async (c) => json(await svc.removeJournalEntry(c.db, c.me.id, num(c.m[1])))],
  ['GET', '/api/market', 'public', async (c) => json(await svc.marketItems(c.db))],
  ['GET', '/api/market/orders', 'member', async (c) => json(await svc.myMarketOrders(c.db, c.me.id))],
  ['POST', `/api/market/${ID}/buy`, 'member', async (c) => json(await svc.buyMarketItem(c.db, c.me.id, num(c.m[1]), c.body.quantity || 1, c.now))],

  // Staff
  ['POST', `/api/admin/members/${ID}/grant`, 'staff', async (c) => json(await svc.grantService(c.db, c.me.id, num(c.m[1]), c.body.service, c.body.note, c.now))],
  ['POST', '/api/admin/market/items', 'staff', async (c) => json(await svc.addMarketItem(c.db, c.me.id, c.body, c.body.note))],
  ['GET', '/api/admin/market/orders', 'staff', async (c) => json(await svc.marketQueue(c.db))],
  ['POST', `/api/admin/market/orders/${ID}`, 'staff', async (c) => json(await svc.settleMarketOrder(c.db, c.me.id, num(c.m[1]), c.body.to, c.body.note, c.now, { carrier: c.body.carrier, tracking: c.body.tracking }))],
  // New members to review (one account per person)
  ['POST', `/api/admin/members/${ID}/nickname`, 'staff', async (c) => json(await admin.setNickname(c.db, c.me.id, num(c.m[1]), c.body.nickname, c.body.note))],
  ['GET', '/api/admin/new-members', 'staff', async (c) => json(await newMembers.reviewQueue(c.db))],
  ['GET', `/api/admin/members/${ID}/duplicates`, 'staff', async (c) => json(await newMembers.duplicateSigns(c.db, num(c.m[1])))],
  ['POST', `/api/admin/new-members/${ID}`, 'staff', async (c) => json(await newMembers.decideNewMember(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  // Books for Kids
  ['GET', '/api/kids', 'public', async (c) => json(await kids.kidsOverview(c.db), 200, { 'cache-control': 'public, max-age=60' })],
  ['GET', '/api/kids/mine', 'member', async (c) => json(await kids.myGiving(c.db, c.me.id))],
  ['POST', '/api/kids/give', 'member', async (c) => json(await kids.giveToSchool(c.db, c.me.id, c.body, c.now))],
  ['POST', '/api/kids/schools', 'member', async (c) => json(await kids.nominateSchool(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/admin/kids', 'staff', async (c) => json(await kids.kidsQueue(c.db))],
  ['POST', `/api/admin/kids/schools/${ID}`, 'staff', async (c) => json(await kids.decideSchool(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['POST', `/api/admin/kids/schools/${ID}/stage`, 'staff', async (c) => json(await kids.schoolStage(c.db, c.me.id, num(c.m[1]), c.body.to, c.body.note, c.now))],
  // Test site only: clear the swaps between Sample members and make a fresh set (books in every state).
  ['POST', '/api/admin/sample-reset', 'staff', async (c) => {
    const out = await resetSampleSwaps(c.db, c.now);
    if (out.reset) await c.db.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, 'sample_reset', 'sample swaps', $2)`,
      [c.me.id, `Reset Sample swaps: ${out.made.onTheWay} on the way, ${out.made.toMail} to mail, ${out.made.waiting} waiting, ${out.made.received} received, ${out.made.openWishes} open wishes`]);
    return json(out);
  }],
  ['GET', '/api/admin/overview', 'staff', async (c) => json(await admin.overview(c.db))],
  ['GET', '/api/health', 'public', async (c) => { const h = await health(c.db, c.now); return json(h, h.ok ? 200 : 503, { 'cache-control': 'no-store' }); }],
  ['GET', '/api/genres', 'public', async (c) => json(await browse.genres(c.db), 200, { 'cache-control': 'public, max-age=3600' })],
  ['GET', '/api/browse', 'public', async (c) => { const p = c.url.searchParams; return json(await browse.browseBooks(c.db, { genre: p.get('genre'), notGenre: p.get('notgenre'), publisher: p.get('publisher'), pubMode: p.get('pubmode') || 'includes', format: p.get('format'), available: p.get('available') === '1', sort: p.get('sort') || 'new', page: p.get('page') }), 200, { 'cache-control': 'public, max-age=60' }); }],
  ['GET', '/api/saved-searches', 'member', async (c) => json(await browse.mySearches(c.db, c.me.id))],
  ['POST', '/api/saved-searches', 'member', async (c) => json(await browse.saveSearch(c.db, c.me.id, c.body, c.now))],
  ['POST', `/api/saved-searches/${ID}`, 'member', async (c) => json(await browse.changeSearch(c.db, c.me.id, num(c.m[1]), c.body))],
  ['GET', '/api/home', 'public', async (c) => json(await homeSections(c.db, c.now), 200, { 'cache-control': 'public, max-age=120' })],
  ['GET', '/api/site', 'public', async (c) => json(await readOnlyState(c.db, c.env), 200, { 'cache-control': 'no-store' })],
  ['POST', '/api/admin/read-only', 'staff', async (c) => json(await setReadOnly(c.db, c.me.id, !!c.body.on, c.body.message))],
  ['GET', '/api/admin/ledger-checks', 'staff', async (c) => json(await recentChecks(c.db))],
  ['GET', '/api/admin/members', 'staff', async (c) => json(await admin.findMembers(c.db, c.url.searchParams.get('q')))],
  ['GET', `/api/admin/members/${ID}`, 'staff', async (c) => {
    const id = num(c.m[1]);
    const [rec, notes, roles] = await Promise.all([admin.memberRecord(c.db, id), tools.memberNotes(c.db, id), tools.rolesOf(c.db, id)]);
    return json({ ...rec, notes, roles: roles.roles });
  }],
  // C28 Staff Desk tools (src/server/staff-tools.js)
  ['POST', `/api/admin/members/${ID}/notes`, 'staff', async (c) => json(await tools.addMemberNote(c.db, c.me.id, num(c.m[1]), c.body.body, c.body.pinned, c.now))],
  ['POST', `/api/admin/notes/${ID}/remove`, 'staff', async (c) => json(await tools.removeMemberNote(c.db, c.me.id, num(c.m[1]), c.now))],
  ['POST', `/api/admin/members/${ID}/role`, 'staff', async (c) => json(await tools.setRole(c.db, c.me.id, num(c.m[1]), c.body.role, c.body.on !== false, c.body.note, c.now))],
  ['GET', '/api/admin/volunteers', 'staff', async (c) => json(await tools.volunteers(c.db))],
  ['GET', '/api/admin/box-desk', 'staff', async (c) => json(await tools.boxDesk(c.db, c.now))],
  ['POST', `/api/admin/box-trades/${ID}/nudge`, 'staff', async (c) => json(await tools.nudgeTrade(c.db, c.me.id, num(c.m[1]), c.body.note, c.now))],
  ['POST', '/api/admin/box-match', 'staff', async (c) => json(await tools.suggestBoxMatch(c.db, c.me.id, num(c.body.a), num(c.body.b)))],
  ['GET', '/api/admin/reports', 'staff', async (c) => json(await tools.reports(c.db, c.now))],
  // Volunteers (Book Data, Game Moderators) and staff. Each call checks the role itself.
  ['GET', '/api/volunteer/me', 'member', async (c) => json(await tools.rolesOf(c.db, c.me.id))],
  ['GET', '/api/volunteer/books', 'member', async (c) => { await tools.requireRole(c.db, c.me.id, 'book_data'); return json(await tools.findBooks(c.db, c.url.searchParams.get('q'))); }],
  ['POST', `/api/volunteer/books/${ID}`, 'member', async (c) => json(await tools.editWork(c.db, c.me.id, num(c.m[1]), c.body, c.body.note))],
  ['POST', '/api/volunteer/editions/([0-9Xx-]{10,17})', 'member', async (c) => json(await tools.editEdition(c.db, c.me.id, c.m[1], c.body, c.body.note))],
  ['POST', '/api/volunteer/merge', 'member', async (c) => json(await tools.mergeWorks(c.db, c.me.id, c.body.keepId, c.body.mergeId, c.body.note))],
  ['POST', `/api/posts/${ID}/moderate`, 'member', async (c) => json(await tools.moderateFromPost(c.db, c.me.id, 'post', num(c.m[1]), c.body.hidden !== false, c.body.note))],
  ['POST', `/api/topics/${ID}/moderate`, 'member', async (c) => json(await tools.moderateFromPost(c.db, c.me.id, 'topic', num(c.m[1]), c.body.hidden !== false, c.body.note))],
  ['POST', `/api/admin/members/${ID}/adjust`, 'staff', async (c) => json(await admin.adjustBalance(c.db, c.me.id, num(c.m[1]), c.body.kind, c.body.amount, c.body.note))],
  ['POST', `/api/admin/members/${ID}/status`, 'staff', async (c) => json(await admin.setMemberStatus(c.db, c.me.id, num(c.m[1]), c.body.status, c.body.note))],
  ['POST', `/api/admin/requests/${ID}`, 'staff', async (c) => json(await admin.settleRequest(c.db, c.me.id, num(c.m[1]), c.body.to, c.body.note, c.now))],
  ['POST', '/api/admin/moderate', 'staff', async (c) => json(await admin.moderate(c.db, c.me.id, c.body.kind, num(c.body.id), c.body.hidden, c.body.note))],
  ['GET', '/api/admin/tickets', 'staff', async (c) => json(await admin.tickets(c.db, c.url.searchParams.get('status') || 'open', c.url.searchParams.get('kind')))],
  ['POST', `/api/admin/tickets/${ID}`, 'staff', async (c) => json(await admin.closeTicket(c.db, c.me.id, num(c.m[1]), c.body.status, c.body.note, c.body.reply))],
  // My Account, history, lists, Giving, reviews, Top 100s and Honor Roll.
  ['GET', '/api/account', 'member', async (c) => json(await acct.account(c.db, c.me.id, c.now))],
  ['POST', '/api/account/profile', 'member', async (c) => json(await acct.updateProfile(c.db, c.me.id, c.body))],
  ['POST', '/api/account/address', 'member', async (c) => json(await acct.updateAddress(c.db, c.me.id, c.body))],
  ['POST', '/api/account/genres', 'member', async (c) => json(await acct.setFavoriteGenres(c.db, c.me.id, c.body))],
  ['POST', '/api/account/prefs', 'member', async (c) => json(await acct.setPrefs(c.db, c.me.id, c.body))],
  ['POST', '/api/account/vacation', 'member', async (c) => json(await acct.setVacation(c.db, c.me.id, c.body.on === true, c.now))],
  ['GET', '/api/history', 'member', async (c) => json(await acct.history(c.db, c.me.id, { before: c.url.searchParams.get('before'), now: c.now }))],
  ['POST', '/api/import/preview', 'member', async (c) => json(await imp.previewImport(c.db, c.me.id, c.body?.books))],
  ['POST', '/api/import/apply', 'member', async (c) => json(await imp.applyImport(c.db, c.me.id, c.body?.items, c.now))],
  ['GET', '/api/lists', 'member', async (c) => json(await acct.myLists(c.db, c.me.id))],
  ['POST', '/api/lists', 'member', async (c) => json(await acct.addToList(c.db, c.me.id, c.body, { fetch: c.fetch, env: c.env }, c.now))],
  ['POST', `/api/lists/${ID}/remove`, 'member', async (c) => json(await acct.removeFromList(c.db, c.me.id, num(c.m[1])))],
  ['GET', '/api/causes', 'public', async (c) => json(await acct.causes(c.db))],
  ['POST', '/api/give', 'member', async (c) => json(await acct.give(c.db, c.me.id, c.body, c.now))],
  ['GET', `/api/works/${ID}/my-review`, 'member', async (c) => json({ review: await acct.myReview(c.db, c.me.id, num(c.m[1])) })],
  ['POST', `/api/works/${ID}/review`, 'member', async (c) => json(await acct.writeReview(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['POST', `/api/works/${ID}/review/remove`, 'member', async (c) => json(await acct.removeReview(c.db, c.me.id, num(c.m[1])))],
  ['GET', '/api/members/lookup', 'member', async (c) => json(await msg.lookupNicknames(c.db, c.me.id, c.url.searchParams.get('q')))],
  ['GET', '/api/messages', 'member', async (c) => json(await msg.mailbox(c.db, c.me.id))],
  ['POST', '/api/messages', 'member', async (c) => json(await msg.sendMessage(c.db, c.me.id, c.body, c.now))],
  ['POST', `/api/messages/${ID}/read`, 'member', async (c) => json(await msg.markRead(c.db, c.me.id, num(c.m[1]), c.now))],
  ['POST', `/api/messages/${ID}/remove`, 'member', async (c) => json(await msg.deleteMessage(c.db, c.me.id, num(c.m[1])))],
  ['POST', `/api/messages/${ID}/report`, 'member', async (c) => json(await msg.reportMessage(c.db, c.me.id, num(c.m[1]), c.now))],
  ['GET', '/api/account/conditions', 'member', async (c) => json(await msg.conditions(c.db, c.me.id))],
  ['POST', '/api/account/conditions', 'member', async (c) => json(await msg.setConditions(c.db, c.me.id, c.body))],
  ['GET', `/api/requests/${ID}/wrapper`, 'member', async (c) => json(await msg.wrapper(c.db, c.me.id, num(c.m[1]), c.now))],
  ['GET', '/api/top-100', 'public', async (c) => json(await acct.top100(c.db), 200, { 'cache-control': 'public, max-age=600' })],
  ['GET', '/api/honor-roll', 'public', async (c) => json(await acct.honorRoll(c.db), 200, { 'cache-control': 'public, max-age=600' })],
  // Stamps, the Honor Roll, spotlights, Helpful and Thank you, Welcome Credits.
  ['GET', '/api/stamps', 'member', async (c) => json(await rw.myStamps(c.db, c.me.id, c.now))],
  ['GET', '/api/members/([A-Za-z0-9 ._%-]{2,90})/stamps', 'public', async (c) => json(await rw.memberStamps(c.db, decodeURIComponent(c.m[1]), c.now), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/honor-rolls', 'public', async (c) => json(await rw.honorRolls(c.db, c.url.searchParams.get('period') || 'month', c.now), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/spotlights', 'public', async (c) => json(await rw.spotlights(c.db, c.now), 200, { 'cache-control': 'public, max-age=300' })],
  ['POST', `/api/reviews/${ID}/helpful`, 'member', async (c) => json(await rw.markHelpful(c.db, c.me.id, num(c.m[1]), c.body.on !== false, c.now))],
  ['GET', `/api/works/${ID}/my-helpful`, 'member', async (c) => json({ reviewIds: await rw.myHelpful(c.db, c.me.id, num(c.m[1])) })],
  ['POST', `/api/posts/${ID}/thanks`, 'member', async (c) => json(await rw.thankPost(c.db, c.me.id, num(c.m[1]), c.body.on !== false, c.now))],
  // Welcome back, reactions, photos.
  ['GET', '/api/welcome-back', 'member', async (c) => json(await fun.welcomeBackSummary(c.db, c.me.id, c.now))],
  ['GET', '/api/reactions', 'public', async (c) => json(await fun.reactionsFor(c.db, c.url.searchParams.get('kind'), String(c.url.searchParams.get('ids') || '').split(',').slice(0, 100), c.me?.id ?? null))],
  ['POST', `/api/(post|review)s/${ID}/react`, 'member', async (c) => json(await fun.react(c.db, c.me.id, c.m[1], num(c.m[2]), String(c.body.emoji || ''), c.body.on !== false, c.now))],
  ['POST', `/api/posts/${ID}/photos`, 'member', async (c) => json(await fun.addPostPhoto(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['GET', `/api/photos/${ID}`, 'public', async (c) => {
    const f = await fun.photoFile(c.db, num(c.m[1]), c.me);
    return new Response(f.bytes, { headers: { 'content-type': f.mime, 'cache-control': f.public ? 'public, max-age=86400' : 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
  }],
  ['GET', '/api/admin/welcome-back', 'staff', async (c) => json(await fun.welcomeBackWindow(c.db))],
  ['POST', '/api/admin/welcome-back', 'staff', async (c) => json(await fun.setWelcomeBackUntil(c.db, c.me.id, c.body.until, c.body.note))],
  ['GET', '/api/admin/photos', 'staff', async (c) => json(await fun.photoQueue(c.db))],
  ['POST', `/api/admin/photos/${ID}`, 'staff', async (c) => json(await fun.reviewPhoto(c.db, c.me.id, num(c.m[1]), String(c.body.decision), c.body.note, c.now))],
  ['POST', '/api/admin/spotlights/photo', 'staff', async (c) => {
    const kind = String(c.body.kind || '');
    if (!SPOTLIGHTS[kind]) throw new ClubError('bad_request');
    return json(await fun.spotlightPhoto(c.db, c.me.id, kind, SPOTLIGHTS[kind].period(c.now), c.body, c.now));
  }],
  ['GET', '/api/admin/spotlights', 'staff', async (c) => json({ current: await rw.spotlights(c.db, c.now), suggestions: await rw.memberOfWeekSuggestions(c.db, c.now) })],
  ['POST', '/api/admin/spotlights', 'staff', async (c) => json(await rw.chooseSpotlight(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/admin/actions', 'staff', async (c) => json(await admin.recentActions(c.db))],
  // Kiosk, gift certificates, Printable Postage and email choices (src/server/kiosk-routes.js).
  // More feeling: copy travel, thank-you notes, Wish Granted, Club Stories, Meet the Staff, Year in Books.
  ['GET', '/api/copies/travel', 'public', async (c) => json(await feel.copyTravel(c.db, String(c.url.searchParams.get('ids') || '').split(',')), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', `/api/requests/${ID}/granted`, 'member', async (c) => json(await feel.grantedInfo(c.db, c.me.id, num(c.m[1]), c.now))],
  ['POST', `/api/requests/${ID}/thanks`, 'member', async (c) => json(await feel.sendThanks(c.db, c.me.id, num(c.m[1]), c.body.note, c.now))],
  ['GET', '/api/thanks', 'member', async (c) => json(await feel.myThanks(c.db, c.me.id))],
  ['POST', '/api/thanks/read', 'member', async (c) => json(await feel.readThanks(c.db, c.me.id, c.now))],
  ['POST', `/api/thanks/${ID}/report`, 'member', async (c) => json(await feel.reportThanks(c.db, c.me.id, num(c.m[1]), c.now))],
  ['GET', '/api/stories', 'public', async (c) => json(await feel.clubStories(c.db), 200, { 'cache-control': 'public, max-age=300' })],
  ['POST', '/api/stories', 'member', async (c) => json(await feel.submitStory(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/staff-profiles', 'public', async (c) => json(await feel.staffProfiles(c.db), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/my-map', 'member', async (c) => json(await feel.clubMap(c.db, c.me.id))],
  ['GET', '/api/year-in-books', 'member', async (c) => json(await feel.yearInBooks(c.db, c.me.id, c.url.searchParams.get('year'), c.now))],
  ['GET', '/api/admin/thanks', 'staff', async (c) => json(await feel.thanksQueue(c.db))],
  ['POST', `/api/admin/thanks/${ID}`, 'staff', async (c) => json(await feel.decideThanks(c.db, c.me.id, num(c.m[1]), c.body.hide === true, c.body.note))],
  ['GET', '/api/admin/stories', 'staff', async (c) => json(await feel.storyQueue(c.db))],
  ['POST', `/api/admin/stories/${ID}`, 'staff', async (c) => json(await feel.decideStory(c.db, c.me.id, num(c.m[1]), String(c.body.status), c.body.note, c.now))],
  ['GET', '/api/admin/staff-profiles', 'staff', async (c) => json(await feel.staffProfiles(c.db, true))],
  ['POST', '/api/admin/staff-profiles', 'staff', async (c) => json(await feel.saveStaffProfile(c.db, c.me.id, c.body))],
  // The club, grown up: tips, kudos, standing, Guestbook, Album, hauls, videos, Book Clubs, Gatherings, Home extras.
  ['GET', '/api/page-tips', 'member', async (c) => json(await life.pageTips(c.db, c.me.id))],
  ['POST', '/api/page-tips', 'member', async (c) => json(await life.setPageTips(c.db, c.me.id, c.body.on === true))],
  ['POST', '/api/members/([A-Za-z0-9 ._%-]{2,90})/kudos', 'member', async (c) => json(await life.giveKudos(c.db, c.me.id, decodeURIComponent(c.m[1]), c.body.note, c.now))],
  ['GET', '/api/members/([A-Za-z0-9 ._%-]{2,90})/standing', 'public', async (c) => json(await life.standingByNickname(c.db, decodeURIComponent(c.m[1]), c.now), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/standings', 'public', async (c) => json(await life.standingsFor(c.db, String(c.url.searchParams.get('ids') || '').split(',').filter(Boolean), c.now), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/guestbook', 'public', async (c) => json(await life.guestbook(c.db))],
  ['POST', '/api/guestbook', 'member', async (c) => json(await life.signGuestbook(c.db, c.me.id, c.body.body, c.now))],
  ['POST', `/api/guestbook/${ID}/report`, 'member', async (c) => json(await life.reportGuestbook(c.db, c.me.id, num(c.m[1]), c.now))],
  ['GET', '/api/album', 'public', async (c) => json(await life.album(c.db, { before: c.url.searchParams.get('before') }))],
  ['POST', '/api/album', 'member', async (c) => json(await life.addAlbumPhoto(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/hauls', 'public', async (c) => json(await life.hauls(c.db))],
  ['GET', '/api/hauls/books', 'member', async (c) => json(await life.haulCandidates(c.db, c.me.id, c.now))],
  ['POST', '/api/hauls', 'member', async (c) => json(await life.postHaul(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/videos', 'public', async (c) => json(await life.videos(c.db))],
  ['POST', '/api/videos', 'member', async (c) => json(await life.submitVideo(c.db, c.me.id, c.body, c.now))],
  ['GET', '/api/creators', 'public', async (c) => json(await life.creators(c.db))],
  ['GET', '/api/creators/me', 'member', async (c) => json({ on: !!(await c.db.query(`SELECT creator_public FROM members WHERE id = $1`, [c.me.id]))[0]?.creator_public })],
  ['POST', '/api/creators/me', 'member', async (c) => json(await life.setCreator(c.db, c.me.id, c.body.on === true))],
  ['GET', '/api/book-clubs', 'public', async (c) => json(await life.clubGroups(c.db, c.me?.id ?? null))],
  ['POST', '/api/book-clubs/([a-z0-9-]{2,40})/join', 'member', async (c) => json(await life.joinGroup(c.db, c.me.id, c.m[1], c.body.on !== false))],
  ['GET', '/api/gatherings', 'member', async (c) => json(await life.gatherings(c.db, c.me?.id ?? null, c.now))],
  ['POST', '/api/gatherings', 'member', async (c) => json(await life.proposeGathering(c.db, c.me.id, c.body, c.now))],
  ['POST', `/api/gatherings/${ID}/rsvp`, 'member', async (c) => json(await life.rsvp(c.db, c.me.id, num(c.m[1]), c.body.on !== false, c.now))],
  ['POST', `/api/gatherings/${ID}/photos`, 'member', async (c) => json(await life.addGatheringPhoto(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['GET', `/api/requests/${ID}/photos`, 'member', async (c) => json(await life.swapPhotos(c.db, c.me.id, num(c.m[1])))],
  ['POST', `/api/requests/${ID}/photos`, 'member', async (c) => json(await life.addSwapPhoto(c.db, c.me.id, num(c.m[1]), c.body, c.now))],
  ['GET', '/api/happy-swaps', 'public', async (c) => json(await life.happySwaps(c.db), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', '/api/swap-map', 'public', async (c) => json(await life.liveSwapMap(c.db, c.now, c.url.searchParams.get('hours')), 200, { 'cache-control': 'public, max-age=600' })],
  ['GET', '/api/member-regions', 'public', async (c) => json(await life.activeMemberRegions(c.db, c.now), 200, { 'cache-control': 'public, max-age=3600' })],
  ['GET', '/api/swap-map/me', 'member', async (c) => json(await life.swapMapChoice(c.db, c.me.id))],
  ['POST', '/api/swap-map/me', 'member', async (c) => json(await life.setSwapMapChoice(c.db, c.me.id, c.body.shown === true))],
  ['GET', '/api/home-extras', 'public', async (c) => json({ ...(await life.homeStats(c.db, c.now)), onThisDay: await life.onThisDay(c.db, c.now), haulOfWeek: await life.haulOfWeek(c.db, c.now), album: (await life.album(c.db, { limit: 8 })) }, 200, { 'cache-control': 'public, max-age=120' })],
  ['GET', '/api/members-like-you', 'member', async (c) => json(await life.membersLikeYou(c.db, c.me.id))],
  ['GET', '/api/admin/club-life', 'staff', async (c) => json({
    standingThanks: await life.standingThanksList(c.db, c.now), mugs: await life.mugList(c.db, c.now), guestbook: await life.guestbookQueue(c.db),
    videos: await life.videoQueue(c.db), gatherings: await life.gatheringQueue(c.db), stats: (await life.homeStats(c.db, c.now)).stats,
  })],
  ['POST', `/api/admin/standing-thanks/${ID}`, 'staff', async (c) => json(await life.giveStandingThanks(c.db, c.me.id, num(c.m[1]), c.body.note, c.now))],
  ['POST', '/api/admin/mug-list', 'staff', async (c) => json(await life.setMugList(c.db, c.me.id, c.body.on === true, c.body.note))],
  ['POST', `/api/admin/mugs/${ID}`, 'staff', async (c) => json(await life.markMugSent(c.db, c.me.id, num(c.m[1]), c.body.note, c.now))],
  ['POST', `/api/admin/guestbook/${ID}`, 'staff', async (c) => json(await life.decideGuestbook(c.db, c.me.id, num(c.m[1]), c.body.hide === true, c.body.note))],
  ['POST', `/api/admin/videos/${ID}`, 'staff', async (c) => json(await life.decideVideo(c.db, c.me.id, num(c.m[1]), String(c.body.status), c.body.note, c.now))],
  ['POST', `/api/admin/gatherings/${ID}`, 'staff', async (c) => json(await life.decideGathering(c.db, c.me.id, num(c.m[1]), String(c.body.status), c.body.note))],
  ['POST', `/api/admin/haul-of-week/${ID}`, 'staff', async (c) => json(await life.chooseHaulOfWeek(c.db, c.me.id, num(c.m[1]), c.body.note, c.now))],
  ['POST', '/api/admin/home-stats', 'staff', async (c) => json(await life.setHomeStat(c.db, c.me.id, String(c.body.id), c.body.value, c.body.note))],
  ...KIOSK_ROUTES(json),
].map(([method, pattern, who, fn]) => ({ method, re: new RegExp(`^${pattern}$`), who, fn }));

/** handle(request, { db, mailer, env, fetch, now }) -> Response */
export async function handle(req, { db, mailer, env = {}, fetch: fetchFn = globalThis.fetch, now = new Date() }) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = req.method;
  try {
    if (method === 'POST') {
      // Cross-site posts are refused: the browser's Origin must be this site.
      const origin = req.headers.get('origin');
      if (!origin || origin !== url.origin) throw new ClubError('bad_origin', 403);
    } else if (method !== 'GET') throw new ClubError('bad_request', 405);

    let route = null, m = null, pathKnown = false;
    for (const r of ROUTES) {
      const hit = path.match(r.re);
      if (!hit) continue;
      pathKnown = true;
      if (r.method === method) { route = r; m = hit; break; }
    }
    if (!route) throw new ClubError(pathKnown ? 'bad_request' : 'not_found', pathKnown ? 405 : 404);

    const me = await memberForSession(db, cookieToken(req), now);
    if (route.who !== 'public' && !me) throw new ClubError('sign_in', 401);
    if (route.who === 'staff') await admin.requireStaff(db, me.id);
    if (me) life.touchSeen(db, me.id, now).catch(() => {}); // for "members here now"
    if (method === 'POST' && !ALLOWED_READ_ONLY.has(path) && (await readOnlyState(db, env)).on) throw new ClubError('read_only', 503);
    const body = method === 'POST' ? await readBody(req) : {};
    // Cloudflare puts the visitor's address here. Used only (hashed) for rate limits.
    const ip = req.headers.get('cf-connecting-ip') || null;
    return await route.fn({ req, url, m, me, body, db, now, env, fetch: fetchFn, mailer, ip });
  } catch (e) {
    if (e instanceof ClubError) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: 'server' }, 500);
  }
}
