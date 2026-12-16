// Stamps, the Book Passport, standing, the Honor Roll, spotlights and Welcome Credits. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as rw from '../src/server/rewards.js';
import { stampsFor, passportFor, standingFor, PLACES, weekStart, monthStart, dailyPick, welcomeSteps, yearsBetween, STAMPS } from '../src/lib/rewards.js';
import { requestCopy, moveRequestTo } from '../src/server/club.js';
import { postBook } from '../src/server/member.js';
import { newTopic, reply, topic } from '../src/server/community.js';
import { writeReview } from '../src/server/account.js';
import { reviewsFor } from '../src/server/metadata.js';
import { moderate } from '../src/server/admin.js';
import { handle } from '../src/server/api.js';

const T0 = new Date('2026-12-10T15:00:00Z'); // a Thursday
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
const LONG = 'A slow, kind book about a lighthouse keeper and the town that forgot him. The middle drags a little, but the last fifty pages had me reading past midnight. Recommended.';

async function joined(id, date) { await h.db.query(`UPDATE members SET joined_on = $2 WHERE id = $1`, [id, date]); }
async function listed(id, nickname) { await h.db.query(`UPDATE members SET honor_roll = true, nickname = $2 WHERE id = $1`, [id, nickname]); }
async function address(id, line1, zip = '30301') {
  await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, $2, 'Sampleton', 'GA', $3)`, [id, line1, zip]);
}
/** A whole swap, from request to the given end. */
async function swap(sender, reader, title = 'Sample Swap Book', end = 'received', at = T0) {
  const { isbn, workId } = await h.work(title);
  const copy = await h.post(sender, isbn);
  const { requestId } = await requestCopy(h.db, reader, copy, at);
  await moveRequestTo(h.db, sender, requestId, 'accepted', at);
  await moveRequestTo(h.db, sender, requestId, 'mailed', at);
  await moveRequestTo(h.db, reader, requestId, end, at);
  return { requestId, workId, isbn };
}

describe('Stamp, Book Passport and standing rules (pure)', () => {
  it('earns Stamps at each step and offers the next one in each line', () => {
    const { earned, next } = stampsFor({ mailed: 12, reviews: 0, years: 6 });
    expect(earned.map((s) => s.id)).toEqual(['mailed_1', 'mailed_10', 'years_1', 'years_5']);
    expect(next.find((s) => s.stat === 'mailed')).toMatchObject({ id: 'mailed_50', toGo: 38 });
    expect(next.find((s) => s.stat === 'reviews')).toMatchObject({ id: 'review_1', toGo: 1 });
  });
  it('fills Book Passport pages six Stamps at a time, each group issued at its own place', () => {
    expect(passportFor(0)).toMatchObject({ stamps: 0, pages: 1 });
    expect(passportFor(13)).toMatchObject({ stamps: 13, pages: 3, of: STAMPS.length });
    for (const s of STAMPS) expect(PLACES[s.group]?.place).toBeTruthy();
  });
  it('earns standing from swaps and from how many different members said thanks', () => {
    expect(standingFor({}).name).toBe('Member');
    expect(standingFor({ swaps: 50, people: 2 }).name).toBe('Member');
    expect(standingFor({ swaps: 30, people: 12 })).toMatchObject({ name: 'Trusted Member', next: { name: 'Senior Member', swaps: 70, people: 18, years: 1 } });
    expect(standingFor({ swaps: 999, people: 999, years: 2 }).name).toBe('Senior Member');
    expect(new Set(STAMPS.map((s) => s.id)).size).toBe(STAMPS.length);
  });
  it('works out weeks, months, years in the club and a steady daily pick', () => {
    expect(weekStart(T0)).toBe('2026-12-07');
    expect(weekStart(new Date('2026-12-07T00:00:00Z'))).toBe('2026-12-07');
    expect(weekStart(new Date('2026-12-13T23:59:00Z'))).toBe('2026-12-07');
    expect(monthStart(T0)).toBe('2026-12-01');
    expect(yearsBetween('2004-12-11', T0)).toBe(21);
    expect(yearsBetween('2004-12-10', T0)).toBe(22);
    expect(dailyPick([1, 2, 3], T0)).toBe(dailyPick([1, 2, 3], new Date('2026-12-10T23:00:00Z')));
    expect(dailyPick([], T0)).toBe(null);
  });
  it('lists Welcome Credit steps', () => {
    expect(welcomeSteps({ eligible: false })).toEqual({ eligible: false });
    const s = welcomeSteps({ eligible: true, posted: 4, firstMailedOk: true });
    expect(s).toMatchObject({ credits: 2, ready: false, steps: [{ done: false, have: 4 }, { done: true }] });
    expect(welcomeSteps({ eligible: true, posted: 10, firstMailedOk: true }).ready).toBe(true);
    expect(welcomeSteps({ eligible: true, given: true, posted: 10, firstMailedOk: true }).ready).toBe(false);
  });
});

describe('Stamps from real club activity', () => {
  it('counts a mailed book only once it arrives, and a review only if it says something', async () => {
    const a = await h.member('a');
    const b = await h.member('b', { credits: 3 });
    const { workId } = await swap(a, b);
    // Still on the way: no Stamp yet.
    const { isbn: i2 } = await h.work('Sample On The Way');
    const c2 = await h.post(a, i2);
    const { requestId } = await requestCopy(h.db, b, c2, T0);
    await moveRequestTo(h.db, a, requestId, 'accepted', T0);
    await moveRequestTo(h.db, a, requestId, 'mailed', T0);
    await writeReview(h.db, b, workId, { rating: 5, body: 'Loved it.' }, T0);
    const mine = await rw.myStamps(h.db, a, T0);
    expect(mine.stats.mailed).toBe(1);
    expect(mine.stamps.map((s) => s.id)).toContain('mailed_1');
    expect(mine.passport).toMatchObject({ stamps: mine.stamps.length, pages: 1 });
    expect(mine.stamps.every((x) => x.place && /^\d{4}-\d\d-\d\d$/.test(x.on || ''))).toBe(true);
    expect(mine.standing.name).toBe('Member');
    const theirs = await rw.myStamps(h.db, b, T0);
    expect(theirs.stats).toMatchObject({ received: 1, reviews: 0 });
    await writeReview(h.db, b, workId, { rating: 5, body: LONG }, T0);
    expect((await rw.myStamps(h.db, b, T0)).stats.reviews).toBe(1);
  });

  it('counts Helpful and Thank you marks only from established members, never your own', async () => {
    const author = await h.member('author');
    const old = await h.member('old', { credits: 1 });
    const fresh = await h.member('fresh');
    const sender = await h.member('sender');
    await joined(old, '2020-01-01');
    await swap(sender, old, 'Sample Finished Swap', 'received', new Date('2026-11-01T12:00:00Z'));
    const { workId } = await h.work('Sample Reviewed Book');
    await writeReview(h.db, author, workId, { rating: 4, body: LONG }, T0);
    const [{ id: reviewId }] = await h.db.query(`SELECT id FROM reviews WHERE member_id = $1`, [author]);
    await expect(rw.markHelpful(h.db, author, Number(reviewId), true, T0)).rejects.toEqual(err('own_review'));
    await rw.markHelpful(h.db, fresh, Number(reviewId), true, T0); // new member: shown, but doesn't count
    const r = await rw.markHelpful(h.db, old, Number(reviewId), true, T0);
    expect(r.helpful).toBe(2);
    await rw.markHelpful(h.db, old, Number(reviewId), true, T0); // twice is once
    expect((await reviewsFor(h.db, workId)).reviews[0]).toMatchObject({ helpful: 2 });
    expect(await rw.myHelpful(h.db, old, workId)).toEqual([Number(reviewId)]);
    expect((await rw.myStamps(h.db, author, T0)).stats.helpful).toBe(1);

    const { topicId } = await newTopic(h.db, author, 'reading', 'Sample topic', 'What is everyone reading this week, then?', T0);
    const t = await topic(h.db, topicId, old);
    await expect(rw.thankPost(h.db, author, t.posts[0].id, true, T0)).rejects.toEqual(err('own_post'));
    await rw.thankPost(h.db, old, t.posts[0].id, true, T0);
    await rw.thankPost(h.db, fresh, t.posts[0].id, true, T0);
    expect((await topic(h.db, topicId, old)).posts[0]).toMatchObject({ thanks: 2, thanked: true });
    expect((await rw.myStamps(h.db, author, T0)).stats.thanks).toBe(1);
    // Staff hide the post: its thanks stop counting.
    const staff = await h.member('staff');
    await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
    await moderate(h.db, staff, 'post', t.posts[0].id, true, 'Sample moderation');
    expect((await rw.myStamps(h.db, author, T0)).stats.thanks).toBe(0);
    await rw.markHelpful(h.db, old, Number(reviewId), false, T0);
    expect((await rw.myStamps(h.db, author, T0)).stats.helpful).toBe(0);
  });

  it('counts at most 3 forum posts a day, and only posts with a few words', async () => {
    const a = await h.member('a');
    const { topicId } = await newTopic(h.db, a, 'hello', 'Sample hello', 'Hello everyone, new here and glad to be.', T0);
    for (let i = 0; i < 5; i++) await reply(h.db, a, topicId, `Another long enough sample reply number ${i}.`, T0);
    await reply(h.db, a, topicId, 'ok', T0);
    await reply(h.db, a, topicId, 'And one more long enough on the next day.', new Date('2026-12-11T15:00:00Z'));
    const s = await rw.myStamps(h.db, a, T0);
    expect(s.stats).toMatchObject({ posts: 4, saidHello: 1 });
    expect(s.stamps.map((x) => x.id)).toContain('hello');
  });
});

describe('Honor Roll', () => {
  it('lists only members who chose it, by period', async () => {
    const a = await h.member('a');
    const b = await h.member('b', { credits: 5 });
    const hidden = await h.member('hidden');
    await listed(a, 'SampleAnn');
    await swap(a, b, 'Sample One');
    await swap(a, b, 'Sample Two');
    await swap(hidden, b, 'Sample Three');
    await swap(a, b, 'Sample Old', 'received', new Date('2026-10-01T12:00:00Z'));
    // closed_at comes from the move time; the old one is in October.
    const month = await rw.honorRolls(h.db, 'month', T0);
    expect(month.lists.find((l) => l.key === 'mailed').members).toEqual([{ nickname: 'SampleAnn', count: 2 }]);
    const all = await rw.honorRolls(h.db, 'all', T0);
    expect(all.lists.find((l) => l.key === 'mailed').members[0].count).toBe(3);
    expect(all.passports[0]).toMatchObject({ nickname: 'SampleAnn' });
    expect((await rw.honorRolls(h.db, 'nonsense', T0)).period).toBe('month');
    await expect(rw.memberStamps(h.db, 'nobody')).rejects.toEqual(err('not_found'));
    expect((await rw.memberStamps(h.db, 'sampleann', T0)).stamps.length).toBeGreaterThan(0);
  });
});

describe('Spotlights', () => {
  it('works out each spotlight from club activity, and lets staff choose', async () => {
    const a = await h.member('a');
    const b = await h.member('b', { credits: 5 });
    const staff = await h.member('staff');
    await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
    await listed(a, 'SampleAnn');
    const { workId } = await swap(a, b, 'Sample Popular', 'received', new Date('2026-12-09T12:00:00Z'));
    const { isbn: freeIsbn } = await h.work('Sample On A Shelf');
    await h.post(a, freeIsbn);
    const { topicId } = await newTopic(h.db, a, 'reading', 'Sample hot topic', 'What is everyone reading?', T0);
    await reply(h.db, b, topicId, 'A long sample reply here.', T0);

    const s = await rw.spotlights(h.db, T0);
    expect(s.memberOfWeek).toMatchObject({ nickname: 'SampleAnn', chosen: false });
    expect(s.bookOfDay).toMatchObject({ title: 'Sample On A Shelf' });
    expect(s.bookOfWeek).toMatchObject({ title: 'Sample Popular' });
    expect(s.hotTopic).toMatchObject({ title: 'Sample hot topic', replies: 1 });

    // Staff choose a Member of the Week: they get 1 Book Credit, once a week, and the Stamp.
    await expect(rw.chooseSpotlight(h.db, staff, { kind: 'member_week', id: b, note: 'Sample note' }, T0)).rejects.toEqual(err('not_on_honor_roll'));
    await expect(rw.chooseSpotlight(h.db, staff, { kind: 'member_week', id: a, note: '' }, T0)).rejects.toEqual(err('note_needed'));
    const before = (await h.credits(a)).credits;
    expect((await rw.chooseSpotlight(h.db, staff, { kind: 'member_week', id: a, note: 'Wraps every book like a gift.' }, T0)).credited).toBe(1);
    expect((await rw.chooseSpotlight(h.db, staff, { kind: 'member_week', id: a, note: 'Changed the note.' }, T0)).credited).toBe(0);
    expect((await h.credits(a)).credits).toBe(before + 1);
    expect((await rw.spotlights(h.db, T0)).memberOfWeek).toMatchObject({ nickname: 'SampleAnn', note: 'Changed the note.', chosen: true });
    expect((await rw.myStamps(h.db, a, T0)).stamps.map((x) => x.id)).toContain('member_week');
    // Book of the Month picked by staff.
    await rw.chooseSpotlight(h.db, staff, { kind: 'book_month', id: workId, note: 'A staff favorite.' }, T0);
    expect((await rw.spotlights(h.db, T0)).bookOfMonth).toMatchObject({ title: 'Sample Popular', chosen: true });
    const [log] = await h.db.query(`SELECT action FROM staff_actions ORDER BY id DESC LIMIT 1`);
    expect(log.action).toBe('spotlight_book_month');
    // Staff can name a book by ISBN.
    const { isbn: dayIsbn } = await h.work('Sample Staff Pick');
    await rw.chooseSpotlight(h.db, staff, { kind: 'book_day', isbn: dayIsbn, note: 'A staff pick.' }, T0);
    expect((await rw.spotlights(h.db, T0)).bookOfDay).toMatchObject({ title: 'Sample Staff Pick', chosen: true });
    await expect(rw.chooseSpotlight(h.db, staff, { kind: 'book_day', isbn: '0000000000', note: 'Nope.' }, T0)).rejects.toEqual(err('not_found'));
    await expect(rw.chooseSpotlight(h.db, staff, { kind: 'nonsense', id: 1, note: 'Nope.' }, T0)).rejects.toEqual(err('bad_request'));
  });
});

describe('Welcome Credits', () => {
  async function newcomer() {
    const n = await h.member('new');
    await h.db.query(`UPDATE members SET bonus_eligible = true, joined_on = '2026-12-01' WHERE id = $1`, [n]);
    await address(n, '1 Sample Lane');
    return n;
  }
  async function veteran(name = 'vet', line1 = '9 Sample Road') {
    const v = await h.member(name, { credits: 5 });
    await joined(v, '2015-01-01');
    await address(v, line1);
    return v;
  }

  it('waits for 10 posted books and a first book received by an established member', async () => {
    const n = await newcomer();
    const vet = await veteran();
    for (let i = 0; i < 9; i++) { const { isbn } = await h.work(`Sample Shelf ${i}`); await h.post(n, isbn); }
    let w = await rw.welcomeStatus(h.db, n);
    expect(w).toMatchObject({ eligible: true, given: false, ready: false });
    await swap(n, vet, 'Sample First Mailing'); // the 10th book, mailed and received
    expect((await h.credits(n)).credits).toBe(1 + 2); // the mailed credit, plus 2 Welcome Credits
    w = await rw.welcomeStatus(h.db, n);
    expect(w.given).toBe(true);
    // Never twice.
    expect((await rw.maybeGiveWelcomeCredits(h.db, n, T0)).given).toBe(false);
    const [{ n: rows }] = await h.db.query(`SELECT count(*)::int AS n FROM ledger_entries WHERE member_id = $1 AND reason = 'new_member_bonus'`, [n]);
    expect(rows).toBe(1);
  });

  it('does not count a book received with a problem, or sent to a brand-new member', async () => {
    const n = await newcomer();
    const vet = await veteran();
    const other = await h.member('other', { credits: 2 });
    await address(other, '5 Sample Court');
    for (let i = 0; i < 10; i++) { const { isbn } = await h.work(`Sample Shelf ${i}`); await h.post(n, isbn); }
    await swap(n, vet, 'Sample Problem Book', 'received_with_problem');
    await swap(n, other, 'Sample To A New Member');
    expect((await rw.welcomeStatus(h.db, n)).steps[1].done).toBe(false);
    expect((await h.credits(n)).credits).toBe(2); // just the two mailed credits
  });

  it('does not count a book mailed to the same address, and gives one welcome per home', async () => {
    const n = await newcomer();
    const sameHome = await veteran('same', '1 Sample Lane.');
    for (let i = 0; i < 10; i++) { const { isbn } = await h.work(`Sample Shelf ${i}`); await h.post(n, isbn); }
    await swap(n, sameHome, 'Sample Same Home');
    expect((await rw.welcomeStatus(h.db, n)).steps[1].done).toBe(false);

    // A second joiner at an address that already had a welcome gets none.
    const vet = await veteran('vet2', '7 Sample Way');
    await swap(n, vet, 'Sample Real Swap');
    expect((await rw.welcomeStatus(h.db, n)).given).toBe(true);
    const twin = await h.member('twin');
    await h.db.query(`UPDATE members SET bonus_eligible = true WHERE id = $1`, [twin]);
    await address(twin, '1 sample lane');
    for (let i = 0; i < 10; i++) { const { isbn } = await h.work(`Sample Twin ${i}`); await h.post(twin, isbn); }
    await swap(twin, vet, 'Sample Twin Swap');
    expect((await rw.welcomeStatus(h.db, twin)).ready).toBe(true);
    expect((await rw.maybeGiveWelcomeCredits(h.db, twin, T0))).toMatchObject({ given: false, reason: 'address_had_welcome' });
  });

  it('gives imported members nothing, and pays when the 10th book is posted after the first mailing', async () => {
    const imported = await h.member('imported');
    const vet = await veteran();
    await swap(imported, vet, 'Sample Imported Swap');
    expect((await rw.welcomeStatus(h.db, imported)).eligible).toBe(false);

    const n = await newcomer();
    await swap(n, vet, 'Sample Early Mailing');
    for (let i = 0; i < 8; i++) { const { isbn } = await h.work(`Sample Later ${i}`); await h.post(n, isbn); }
    expect((await rw.welcomeStatus(h.db, n)).ready).toBe(false);
    const { isbn } = await h.work('Sample Tenth Book');
    const out = await postBook(h.db, n, isbn, { now: T0 });
    expect(out.welcomeCredits).toBe(2);
  });
});

describe('Rewards API', () => {
  const site = 'https://pbs.example.test';
  it('shows spotlights and the Honor Roll to anyone, and asks guests to sign in to mark or see their Stamps', async () => {
    const ctx = { db: h.db, now: T0 };
    const get = (p) => handle(new Request(site + p), ctx);
    expect((await get('/api/spotlights')).status).toBe(200);
    const hr = await get('/api/honor-rolls?period=week');
    expect((await hr.json()).period).toBe('week');
    expect((await get('/api/stamps')).status).toBe(401);
    expect((await get('/api/admin/spotlights')).status).toBe(401);
    const res = await handle(new Request(site + '/api/reviews/1/helpful', { method: 'POST', headers: { 'content-type': 'application/json', origin: site }, body: '{}' }), ctx);
    expect(res.status).toBe(401);
  });
});

describe('Member of the Week line (QA round 7)', async () => {
  const { weekLine } = await import('../src/lib/rewards.js');
  it('names what the member did, never "0 books"', () => {
    expect(weekLine({ mailed: 0, reviews: 2, thanks: 1 })).toBe('This past week: 2 reviews written and 1 forum thank-you.');
    expect(weekLine({ mailed: 1 })).toBe('This past week: 1 book mailed.');
    expect(weekLine({})).toBe('');
  });
});
