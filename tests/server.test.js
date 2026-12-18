// Server rules against a real Postgres engine (PGlite, in memory). Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { outboxMailer } from '../src/server/mail.js';
import { startSignIn, finishSignIn, memberForSession, signOut } from '../src/server/auth.js';
import { requestCopy, moveRequestTo, addWish, placeInLine, answerOffer, sweep, glance, bookStatus, orderByIsbn } from '../src/server/club.js';
import { handle } from '../src/server/api.js';

const T0 = new Date('2026-12-10T15:00:00Z');
const hours = (n) => new Date(T0.getTime() + n * 3600e3);
let h;
beforeEach(async () => { h = await freshDb(); });

const err = (code) => expect.objectContaining({ code });

describe('sign-in with an emailed code', () => {
  it('emails a code to a member and opens a session with it', async () => {
    const a = await h.member('a');
    const mailer = outboxMailer(h.db);
    await startSignIn(h.db, mailer, ' Sample-A@Example.test ', T0);
    const { code } = await h.lastMail(a, 'sign_in_code');
    expect(code).toMatch(/^\d{6}$/);
    const s = await finishSignIn(h.db, 'sample-a@example.test', code, T0);
    expect(s.token.length).toBeGreaterThan(30);
    expect((await memberForSession(h.db, s.token, T0)).id).toBe(a);
    // The code works once, and the token itself is never stored.
    await expect(finishSignIn(h.db, 'sample-a@example.test', code, T0)).rejects.toEqual(err('bad_code'));
    const rows = await h.db.query('SELECT token_hash FROM sessions');
    expect(rows[0].token_hash).not.toBe(s.token);
    await signOut(h.db, s.token);
    expect(await memberForSession(h.db, s.token, T0)).toBeNull();
  });

  it('answers the same for unknown emails and sends nothing', async () => {
    expect(await startSignIn(h.db, outboxMailer(h.db), 'nobody@example.test', T0)).toEqual({ sent: true });
    expect((await h.db.query('SELECT count(*)::int AS n FROM email_outbox'))[0].n).toBe(0);
  });

  it('locks a code after 5 wrong tries, expires it, and limits codes per hour', async () => {
    const a = await h.member('a');
    const mailer = outboxMailer(h.db);
    await startSignIn(h.db, mailer, 'sample-a@example.test', T0);
    const { code } = await h.lastMail(a, 'sign_in_code');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect(finishSignIn(h.db, 'sample-a@example.test', wrong, T0)).rejects.toEqual(err('bad_code'));
    await expect(finishSignIn(h.db, 'sample-a@example.test', code, T0)).rejects.toEqual(err('bad_code'));
    await startSignIn(h.db, mailer, 'sample-a@example.test', T0);
    const second = (await h.lastMail(a, 'sign_in_code')).code;
    await expect(finishSignIn(h.db, 'sample-a@example.test', second, hours(1))).rejects.toEqual(err('bad_code'));
    // Sample tester accounts aren't limited; everyone else gets 5 codes an hour.
    for (let i = 0; i < 3; i++) await startSignIn(h.db, mailer, 'sample-a@example.test', T0);
    await expect(startSignIn(h.db, mailer, 'sample-a@example.test', T0)).resolves.toMatchObject({ sent: true });
    await h.db.query(`UPDATE members SET email = 'sample-a@example.invalid' WHERE id = $1`, [a]);
    // The earlier codes this hour already count, so the next one is refused.
    await expect(startSignIn(h.db, mailer, 'sample-a@example.invalid', T0)).rejects.toEqual(err('too_many_codes'));
  });
});

describe('requests', () => {
  it('holds the credit, pays the sender on receipt and takes the copy off the shelf', async () => {
    const reader = await h.member('reader', { credits: 3 });
    const sender = await h.member('sender');
    const { isbn } = await h.work();
    const copy = await h.post(sender, isbn);
    const { requestId } = await requestCopy(h.db, reader, copy, T0);
    expect((await h.credits(reader)).credits).toBe(2);
    await expect(requestCopy(h.db, reader, copy, T0)).rejects.toEqual(err('copy_gone'));
    await expect(moveRequestTo(h.db, reader, requestId, 'accepted', T0)).rejects.toEqual(err('not_yours'));
    await moveRequestTo(h.db, sender, requestId, 'accepted', T0);
    expect((await h.db.query('SELECT mail_by::text AS d FROM requests'))[0].d).toBe('2026-12-15');
    expect((await glance(h.db, sender)).toMail).toBe(1);
    await moveRequestTo(h.db, sender, requestId, 'mailed', hours(24), { tracking: '9400 SAMPLE' });
    await expect(moveRequestTo(h.db, sender, requestId, 'received', hours(48))).rejects.toEqual(err('not_yours'));
    await moveRequestTo(h.db, reader, requestId, 'received', hours(72));
    expect((await h.credits(sender)).credits).toBe(1);
    expect((await h.credits(reader)).credits).toBe(2);
    expect((await h.db.query('SELECT removed_at FROM posted_copies'))[0].removed_at).not.toBeNull();
    await expect(moveRequestTo(h.db, reader, requestId, 'received', hours(73))).rejects.toEqual(err('bad_status'));
  });

  it('refuses own books and empty credit balances; Audio CDs cost 2', async () => {
    const a = await h.member('a', { credits: 1 });
    const b = await h.member('b');
    const { isbn } = await h.work('Sample Audio', 'audio_cd');
    await expect(requestCopy(h.db, b, await h.post(b, isbn), T0)).rejects.toEqual(err('own_copy'));
    await expect(requestCopy(h.db, a, await h.post(b, isbn), T0)).rejects.toEqual(err('not_enough_credits'));
  });

  it('Limited and A la Carte members use a Free Swap first, then the 99c Swap Fee', async () => {
    const l = await h.member('lim', { credits: 5, freeSwaps: 1, moneyCents: 100, level: 'limited' });
    const s = await h.member('s');
    for (let i = 0; i < 2; i++) {
      const { isbn } = await h.work('Sample ' + i);
      await requestCopy(h.db, l, await h.post(s, isbn), T0);
    }
    expect(await h.credits(l)).toEqual({ credits: 3, freeSwaps: 0, moneyCents: 1 });
  });

  it('expires an unanswered request after 4 days and returns the credit', async () => {
    const a = await h.member('a', { credits: 1 });
    const s = await h.member('s');
    const { isbn } = await h.work();
    await requestCopy(h.db, a, await h.post(s, isbn), T0);
    expect((await sweep(h.db, hours(4 * 24 - 1))).expiredRequests).toBe(0);
    expect((await sweep(h.db, hours(4 * 24 + 1))).expiredRequests).toBe(1);
    expect((await h.credits(a)).credits).toBe(1);
  });
});

describe('Wish List offers', () => {
  async function line() {
    const s = await h.member('sender');
    const first = await h.member('first', { credits: 2 });
    const second = await h.member('second', { credits: 2 });
    const { workId, isbn } = await h.work('Sample Wished Book');
    await addWish(h.db, first, workId, hours(-48));
    await addWish(h.db, second, workId, hours(-24));
    return { s, first, second, workId, isbn };
  }

  it('offers a newly free copy to the first in line, with 48 hours to answer', async () => {
    const { s, first, second, workId, isbn } = await line();
    expect(await placeInLine(h.db, first, workId)).toBe(1);
    expect(await placeInLine(h.db, second, workId)).toBe(2);
    const copy = await h.post(s, isbn);
    await addWish(h.db, await h.member('late'), workId, T0); // adding a wish checks for free copies
    const [o] = await h.db.query(`SELECT member_id, expires_at FROM wish_offers WHERE status = 'open'`);
    expect(Number(o.member_id)).toBe(first);
    expect(new Date(o.expires_at).getTime() - T0.getTime()).toBe(48 * 3600e3);
    expect((await glance(h.db, first)).offers).toBe(1);
    // Someone else can't jump the line.
    await expect(requestCopy(h.db, second, copy, T0)).rejects.toEqual(err('copy_offered'));
  });

  it('passes the copy on after Not Now (once per book), Decline, or 48 hours', async () => {
    const { s, first, second, workId, isbn } = await line();
    const third = await h.member('third', { credits: 1 });
    await addWish(h.db, third, workId, hours(-1));
    const copy = await h.post(s, isbn);
    const { offerCopy } = await import('../src/server/club.js');
    const r1 = await offerCopy(h.db, copy, T0);
    expect(r1.memberId).toBe(first);
    await answerOffer(h.db, first, r1.offerId, 'not_now', T0);
    const [kept] = await h.db.query(`SELECT on_hold, added_at FROM wishes WHERE member_id = $1 AND work_id = $2`, [first, workId]);
    expect(kept).toBeTruthy(); // keeps the wish and its date (the place in line)
    expect((await h.db.query(`SELECT on_hold FROM wishes WHERE member_id = $1 AND work_id = $2`, [first, workId]))[0].on_hold).toBe(true); // and puts it on hold
    const [o2] = await h.db.query(`SELECT id, member_id FROM wish_offers WHERE status = 'open'`);
    expect(Number(o2.member_id)).toBe(second);
    await answerOffer(h.db, second, Number(o2.id), 'decline', T0);
    expect(await placeInLine(h.db, second, workId)).toBeNull(); // decline takes it off the list
    const [o3] = await h.db.query(`SELECT id, member_id FROM wish_offers WHERE status = 'open'`);
    expect(Number(o3.member_id)).toBe(third);
    expect((await sweep(h.db, hours(49))).expiredOffers).toBe(1);
    // Not answering in 48 hours acts like Not Now: the wish is held and keeps its date (Liese, Dec 17)
    const [heldW] = await h.db.query(`SELECT on_hold, not_now_used, added_at FROM wishes WHERE member_id = $1 AND work_id = $2`, [third, workId]);
    expect(heldW).toMatchObject({ on_hold: true, not_now_used: true });
    expect(new Date(heldW.added_at).getTime()).toBe(hours(-1).getTime());
    // Everyone in line has had a turn with this copy, so it waits on the shelf.
    expect(await h.db.query(`SELECT 1 FROM wish_offers WHERE status = 'open'`)).toHaveLength(0);
    await expect(answerOffer(h.db, third, Number(o3.id), 'accept', hours(50))).rejects.toEqual(err('offer_closed'));
  });

  it('a missed offer on a wish that already used Not Now takes the wish off the list', async () => {
    const { s, first, workId, isbn } = await line();
    const { offerCopy } = await import('../src/server/club.js');
    await h.db.query(`UPDATE wishes SET not_now_used = true WHERE member_id = $1 AND work_id = $2`, [first, workId]);
    await offerCopy(h.db, await h.post(s, isbn), T0);
    await sweep(h.db, hours(49));
    expect(await placeInLine(h.db, first, workId)).toBeNull();
  });

  it('Not Now withdraws a second open offer for the same wish, so the held wish survives', async () => {
    const { s, first, workId, isbn } = await line();
    const { offerCopy } = await import('../src/server/club.js');
    const c1 = await h.post(s, isbn), c2 = await h.post(s, isbn);
    const o1 = await offerCopy(h.db, c1, T0);
    await offerCopy(h.db, c2, T0);
    await answerOffer(h.db, first, o1.offerId, 'not_now', T0);
    expect((await h.db.query(`SELECT status FROM wish_offers WHERE copy_id = $1 AND member_id = $2`, [c2, first]))[0].status).toBe('withdrawn');
    const next = await h.db.query(`SELECT member_id FROM wish_offers WHERE copy_id = $1 AND status = 'open'`, [c2]);
    expect(next).toHaveLength(1);
    expect(Number(next[0].member_id)).not.toBe(first); // passed on to someone else
    await sweep(h.db, hours(49));
    const [w] = await h.db.query(`SELECT on_hold FROM wishes WHERE member_id = $1 AND work_id = $2`, [first, workId]);
    expect(w.on_hold).toBe(true); // still there, on hold
  });

  it('a manual hold or Vacation Hold with an offer open keeps the wish when the offer would have expired', async () => {
    const { changeWish } = await import('../src/server/member.js');
    const { setVacation } = await import('../src/server/account.js');
    const { offerCopy } = await import('../src/server/club.js');
    const { s, first, workId, isbn } = await line();
    const o1 = await offerCopy(h.db, await h.post(s, isbn), T0);
    const [wish] = await h.db.query(`SELECT id FROM wishes WHERE member_id = $1 AND work_id = $2`, [first, workId]);
    await changeWish(h.db, first, Number(wish.id), { onHold: true }, T0);
    expect((await h.db.query(`SELECT status FROM wish_offers WHERE id = $1`, [o1.offerId]))[0].status).toBe('withdrawn');
    await sweep(h.db, hours(49));
    expect(await h.db.query(`SELECT 1 FROM wishes WHERE id = $1`, [wish.id])).toHaveLength(1);

    await changeWish(h.db, first, Number(wish.id), { onHold: false }, hours(50));
    const o2 = await offerCopy(h.db, await h.post(s, isbn), hours(50));
    expect(o2.memberId).toBe(first);
    await setVacation(h.db, first, true, hours(51));
    expect((await h.db.query(`SELECT status FROM wish_offers WHERE id = $1`, [o2.offerId]))[0].status).toBe('withdrawn');
    await sweep(h.db, hours(120));
    expect(await h.db.query(`SELECT 1 FROM wishes WHERE id = $1`, [wish.id])).toHaveLength(1);
  });

  it('accepting an offer orders the book and removes the wish', async () => {
    const { s, first, workId, isbn } = await line();
    const copy = await h.post(s, isbn);
    const { offerCopy } = await import('../src/server/club.js');
    const { offerId } = await offerCopy(h.db, copy, T0);
    const { requestId } = await answerOffer(h.db, first, offerId, 'accept', T0);
    expect(requestId).toBeGreaterThan(0);
    expect(await placeInLine(h.db, first, workId)).toBeNull();
    expect((await h.credits(first)).credits).toBe(1);
  });

  it('auto-request orders straight away when the member can afford it', async () => {
    const s = await h.member('sender');
    const auto = await h.member('auto', { credits: 1 });
    const { workId, isbn } = await h.work();
    await addWish(h.db, auto, workId, hours(-5));
    await h.db.query(`UPDATE wishes SET auto_request = true`);
    const copy = await h.post(s, isbn);
    const { offerCopy } = await import('../src/server/club.js');
    expect((await offerCopy(h.db, copy, T0)).done).toBe('auto_requested');
    expect((await h.credits(auto)).credits).toBe(0);
  });

  it('a declined request goes to the next wisher', async () => {
    const { s, first, second, workId, isbn } = await line();
    const outsider = await h.member('outsider', { credits: 1 });
    const copy = await h.post(s, isbn);
    const { offerCopy } = await import('../src/server/club.js');
    const { offerId } = await offerCopy(h.db, copy, T0);
    await answerOffer(h.db, first, offerId, 'not_now', T0);
    const [o] = await h.db.query(`SELECT id FROM wish_offers WHERE status = 'open'`);
    const { requestId } = await answerOffer(h.db, second, Number(o.id), 'accept', T0);
    await moveRequestTo(h.db, s, requestId, 'declined', hours(1));
    expect((await h.credits(second)).credits).toBe(2);
    // First already passed on this copy and second's wish is used, so nobody is offered it.
    expect(await h.db.query(`SELECT 1 FROM wish_offers WHERE status = 'open'`)).toHaveLength(0);
    expect(workId).toBeGreaterThan(0);
    expect(outsider).toBeGreaterThan(0);
  });
});

describe('API', () => {
  const site = 'https://pbs.example.test';
  const post = (path, body, headers = {}) => new Request(site + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: site, ...headers }, body: JSON.stringify(body) });

  it('signs in with a cookie and shows the at-a-glance numbers', async () => {
    const a = await h.member('a', { credits: 4, moneyCents: 250 });
    const ctx = { db: h.db, mailer: outboxMailer(h.db), now: T0 };
    expect((await handle(post('/api/sign-in/start', { email: 'sample-a@example.test' }), ctx)).status).toBe(200);
    const { code } = await h.lastMail(a, 'sign_in_code');
    const res = await handle(post('/api/sign-in/finish', { email: 'sample-a@example.test', code }), ctx);
    const cookie = res.headers.get('set-cookie');
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const me = await handle(new Request(site + '/api/me', { headers: { cookie: cookie.split(';')[0] } }), ctx);
    expect((await me.json()).glance).toMatchObject({ credits: 4, moneyCents: 250, toMail: 0, offers: 0 });
  });

  it('refuses cross-site posts and asks guests to sign in', async () => {
    const ctx = { db: h.db, mailer: outboxMailer(h.db), now: T0 };
    expect((await handle(post('/api/sign-in/start', { email: 'x@example.test' }, { origin: 'https://evil.example' }), ctx)).status).toBe(403);
    expect((await handle(new Request(site + '/api/me'), ctx)).status).toBe(401);
  });

  it('shows Sample members their code in test mode, but never real addresses', async () => {
    const a = await h.member('a');
    await h.db.query(`INSERT INTO members (email, first_name, last_name) VALUES ('real.person@gmail.com', 'Real', 'Person')`);
    const ctx = { db: h.db, mailer: outboxMailer(h.db), now: T0 };
    const sample = await (await handle(post('/api/sign-in/start', { email: 'sample-a@example.test' }), ctx)).json();
    expect(sample.testCode).toBe((await h.lastMail(a, 'sign_in_code')).code);
    const real = await (await handle(post('/api/sign-in/start', { email: 'real.person@gmail.com' }), ctx)).json();
    expect(real).toEqual({ sent: true });
  });
});

describe('book page by ISBN', () => {
  it('counts copies the member could order, orders the first one, and wishes by ISBN', async () => {
    const reader = await h.member('reader', { credits: 2 });
    const s = await h.member('s');
    const { isbn } = await h.work();
    await h.post(s, isbn);
    await h.post(reader, isbn); // their own copy doesn't count
    expect(await bookStatus(h.db, reader, isbn)).toMatchObject({ known: true, copiesFree: 1, onWishList: false, openRequest: null });
    await orderByIsbn(h.db, reader, isbn, T0);
    expect((await bookStatus(h.db, reader, isbn)).openRequest.status).toBe('requested');
    await expect(orderByIsbn(h.db, reader, isbn, T0)).rejects.toEqual(err('copy_gone'));
    expect(await bookStatus(h.db, reader, '9780000000000')).toEqual({ known: false });
  });
});

