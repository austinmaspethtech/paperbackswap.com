// Member Card, Wish List, Bookshelf, Community, Help and staff tools against in-memory Postgres. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { requestCopy, moveRequestTo, addWish, offerCopy, viewAddress } from '../src/server/club.js';
import { myRequests, myWishes, changeWish, myShelf, postBook, removeFromShelf } from '../src/server/member.js';
import { forums, topics, topic, newTopic, reply, askTeam } from '../src/server/community.js';
import * as admin from '../src/server/admin.js';
import { handle } from '../src/server/api.js';
import { outboxMailer } from '../src/server/mail.js';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
const address = (id) => h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'GA', '30000')`, [id]);

describe('Member Card', () => {
  it('shows the sender the mailing address only after they say yes', async () => {
    const reader = await h.member('reader', { credits: 1 });
    const sender = await h.member('sender');
    await address(reader);
    const { isbn } = await h.work('Sample Title');
    const { requestId } = await requestCopy(h.db, reader, await h.post(sender, isbn), T0);
    let s = await myRequests(h.db, sender);
    expect(s.toSend[0]).toMatchObject({ title: 'Sample Title', to: 'Sample', shipTo: null, answerBy: '2026-12-14T15:00:00.000Z' });
    expect((await myRequests(h.db, reader)).toMe[0]).toMatchObject({ status: 'requested', from: 'Sample' });
    await moveRequestTo(h.db, sender, requestId, 'accepted', T0);
    s = await myRequests(h.db, sender);
    expect(s.toSend[0]).toMatchObject({ shipTo: null, addressHidden: true }); // the sender opens it on purpose
    await viewAddress(h.db, sender, requestId, T0);
    s = await myRequests(h.db, sender);
    expect(s.toSend[0].shipTo).toMatchObject({ line1: '1 Sample Lane', zip: '30000' });
    await moveRequestTo(h.db, sender, requestId, 'mailed', T0);
    s = await myRequests(h.db, sender);
    expect(s.toSend[0]).toMatchObject({ status: 'mailed', shipTo: null }); // still listed, address hidden again
    expect(s.toSend[0].mailedAt).toBeTruthy();
    expect((await myRequests(h.db, reader)).toMe[0].status).toBe('mailed');
  });
});

describe('Wish List page', () => {
  it('lists wishes with place and open offers; removing a wish withdraws its offer and passes the copy on', async () => {
    const s = await h.member('s');
    const a = await h.member('a', { credits: 1 });
    const b = await h.member('b', { credits: 1 });
    const { workId, isbn } = await h.work('Sample Wish');
    await addWish(h.db, a, workId, new Date('2026-12-01'));
    await addWish(h.db, b, workId, new Date('2026-12-02'));
    const copy = await h.post(s, isbn);
    await offerCopy(h.db, copy, T0);
    const [w] = await myWishes(h.db, a, T0);
    expect(w).toMatchObject({ title: 'Sample Wish', place: 1, offer: { expiresAt: '2026-12-12T15:00:00.000Z' } });
    expect((await myWishes(h.db, b, T0))[0]).toMatchObject({ place: 2, offer: null });
    await changeWish(h.db, a, w.id, { remove: true }, T0);
    expect(await myWishes(h.db, a, T0)).toHaveLength(0);
    await offerCopy(h.db, copy, T0);
    expect((await myWishes(h.db, b, T0))[0].offer).not.toBeNull();
    await expect(changeWish(h.db, a, w.id, { remove: true })).rejects.toEqual(err('not_found'));
  });
});

describe('Bookshelf', () => {
  const lookup = { fetch: async (url) => new Response(JSON.stringify(url.includes('search.json') ? { docs: [{ title: 'A Looked-Up Sample', author_name: ['Sample Writer'] }] } : {}), { status: 200 }) };

  it('posts a catalog book, offers it to the first wisher, and can be removed until requested', async () => {
    const poster = await h.member('poster');
    const wisher = await h.member('wisher', { credits: 1 });
    const { workId, isbn } = await h.work('Sample Shelf Book');
    await addWish(h.db, wisher, workId, T0);
    const r = await postBook(h.db, poster, isbn, { note: 'Like new', now: T0 });
    expect(r).toMatchObject({ title: 'Sample Shelf Book', waiting: 1, offered: true });
    expect((await myShelf(h.db, poster))[0]).toMatchObject({ title: 'Sample Shelf Book', note: 'Like new', requested: null });
    const r2 = await postBook(h.db, poster, isbn, { now: T0 });
    await requestCopy(h.db, wisher, r2.copyId, T0).catch(() => {});
    await removeFromShelf(h.db, poster, r.copyId, T0); // the offer is withdrawn
    expect((await myShelf(h.db, poster)).map((x) => x.id)).not.toContain(r.copyId);
  });

  it('adds an unknown ISBN to the catalog from the lookup, and refuses bad ISBNs', async () => {
    const poster = await h.member('poster');
    const r = await postBook(h.db, poster, '9780306406157', { lookup, now: T0 });
    expect(r.title).toBe('A Looked-Up Sample');
    await expect(postBook(h.db, poster, '12345', { lookup })).rejects.toEqual(err('bad_isbn'));
  });

  it('will not remove a copy someone has requested', async () => {
    const poster = await h.member('poster');
    const reader = await h.member('reader', { credits: 1 });
    const { isbn } = await h.work();
    const copy = await h.post(poster, isbn);
    await requestCopy(h.db, reader, copy, T0);
    await expect(removeFromShelf(h.db, poster, copy, T0)).rejects.toEqual(err('copy_requested'));
  });
});

describe('Community and Help', () => {
  it('lets members start topics and reply; A la Carte members read only', async () => {
    const std = await h.member('std');
    const alc = await h.member('alc', { level: 'alacarte' });
    expect((await forums(h.db)).map((f) => f.slug).filter((s) => s !== 'blogs').slice(0, 5)).toEqual(['reading', 'swapping', 'games', 'hello', 'thoughts']);
    const { topicId } = await newTopic(h.db, std, 'reading', 'Sample: what are you reading?', 'Sample post body', T0);
    await reply(h.db, std, topicId, 'Sample reply', T0);
    await expect(reply(h.db, alc, topicId, 'Hi', T0)).rejects.toEqual(err('read_only_forums'));
    expect((await topics(h.db, 'reading')).topics[0]).toMatchObject({ title: 'Sample: what are you reading?', replies: 1, by: 'Sample' });
    expect((await topic(h.db, topicId)).posts).toHaveLength(2);
  });

  it('takes questions from members and guests, with a limit for guests', async () => {
    const m = await h.member('m');
    await askTeam(h.db, m, { subject: 'Sample question', body: 'Where is my book?' }, T0);
    await expect(askTeam(h.db, null, { subject: 'Sample', body: 'Hi', email: 'nope' }, T0)).rejects.toEqual(err('bad_email'));
    for (let i = 0; i < 3; i++) await askTeam(h.db, null, { subject: 'Sample guest', body: 'Hi', email: 'guest@example.test' }, T0);
    await expect(askTeam(h.db, null, { subject: 'Sample guest', body: 'Hi', email: 'guest@example.test' }, T0)).rejects.toEqual(err('too_many_questions'));
    expect(await admin.tickets(h.db)).toHaveLength(4);
  });
});

describe('Staff tools', () => {
  async function staff() {
    const s = await h.member('staff');
    await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [s]);
    return s;
  }

  it('adjusts balances with a reason, logs it, and never lets a balance go below zero', async () => {
    const s = await staff();
    const m = await h.member('m', { credits: 1 });
    await expect(admin.adjustBalance(h.db, s, m, 'credit', 2, '')).rejects.toEqual(err('note_needed'));
    expect((await admin.adjustBalance(h.db, s, m, 'credit', 2, 'Sample: lost book make-good')).balances.credits).toBe(3);
    await expect(admin.adjustBalance(h.db, s, m, 'credit', -5, 'Sample: too much')).rejects.toEqual(err('would_go_negative'));
    const rec = await admin.memberRecord(h.db, m);
    expect(rec.staffActions[0]).toMatchObject({ action: 'adjust_balance', target: 'credit +2', by: 'Sample' });
    expect(rec.ledger[0]).toMatchObject({ reason: 'staff_adjustment', amount: 2 });
    expect(rec.member.joinedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('gives join dates as YYYY-MM-DD whether the database returns a Date or a string (QA round 8)', () => {
    expect(admin.dayOf(new Date('2026-12-16T00:00:00Z'))).toBe('2026-12-16');
    expect(admin.dayOf('2026-12-16')).toBe('2026-12-16');
    expect(admin.dayOf(null)).toBe(null);
  });

  it('settles a stuck request, hides a post and freezes an account (signing it out)', async () => {
    const s = await staff();
    const reader = await h.member('reader', { credits: 1 });
    const sender = await h.member('sender');
    const { isbn } = await h.work();
    const { requestId } = await requestCopy(h.db, reader, await h.post(sender, isbn), T0);
    await moveRequestTo(h.db, sender, requestId, 'accepted', T0);
    await moveRequestTo(h.db, sender, requestId, 'mailed', T0);
    await admin.settleRequest(h.db, s, requestId, 'lost', 'Sample: never arrived', T0);
    expect((await h.credits(reader)).credits).toBe(1);

    const { topicId } = await newTopic(h.db, reader, 'hello', 'Sample hello', 'Sample text', T0);
    const [post] = await h.db.query(`SELECT id FROM forum_posts WHERE topic_id = $1`, [topicId]);
    await admin.moderate(h.db, s, 'post', Number(post.id), true, 'Sample: off topic');
    expect((await topic(h.db, topicId)).posts).toHaveLength(0);

    await h.db.query(`INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES ('x', $1, now(), now() + interval '1 day')`, [reader]);
    await admin.setMemberStatus(h.db, s, reader, 'frozen', 'Sample: pattern of unmailed books');
    expect(await h.db.query(`SELECT 1 FROM sessions WHERE member_id = $1`, [reader])).toHaveLength(0);
    expect((await admin.findMembers(h.db, 'sample-reader'))[0]).toMatchObject({ status: 'frozen' });
    expect((await admin.recentActions(h.db)).length).toBe(3);
  });

  it('refuses staff pages to ordinary members', async () => {
    const m = await h.member('m');
    const ctx = { db: h.db, mailer: outboxMailer(h.db), now: T0 };
    const site = 'https://pbs.example.test';
    const start = await handle(new Request(site + '/api/sign-in/start', { method: 'POST', headers: { 'content-type': 'application/json', origin: site }, body: JSON.stringify({ email: 'sample-m@example.test' }) }), ctx);
    const code = (await start.json()).testCode;
    const fin = await handle(new Request(site + '/api/sign-in/finish', { method: 'POST', headers: { 'content-type': 'application/json', origin: site }, body: JSON.stringify({ email: 'sample-m@example.test', code }) }), ctx);
    const cookie = fin.headers.get('set-cookie').split(';')[0];
    expect((await handle(new Request(site + '/api/admin/overview', { headers: { cookie } }), ctx)).status).toBe(403);
    expect((await handle(new Request(site + '/api/admin/overview'), ctx)).status).toBe(401);
    const out = await handle(new Request(site + '/api/sign-out', { method: 'POST', headers: { origin: site, cookie } }), ctx);
    expect(out.status).toBe(200);
    expect(m).toBeGreaterThan(0);
  });
});
