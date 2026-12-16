// More feeling: copy travel by state, thank-you notes, Wish Granted, Club Stories, Meet the Staff,
// Year in Books and seasonal banners. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as feel from '../src/server/feeling.js';
import { linkJourney } from '../src/server/editions.js';
import { addWish, requestCopy, moveRequestTo } from '../src/server/club.js';
import { handle } from '../src/server/api.js';
import { seasonFor, SEASONS, usMapSvg, TILES, statesSentence, cleanText, uniqueInOrder, waitPhrase } from '../src/lib/feeling.js';
import { PUBLIC_PAGES, ROBOTS_DISALLOW } from '../src/lib/public-pages.js';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });

async function memberIn(name, state, opts) {
  const id = await h.member(name, opts);
  await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample St', 'Sampleton', $2, '00000')`, [id, state]);
  return id;
}
async function staffMember() {
  const s = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [s]);
  return s;
}
/** A finished swap of `copy` from `from` to `to`, closed at `at`. */
async function swap(copy, from, to, at = T0) {
  const [r] = await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, closed_at) VALUES ($1, $2, $3, 'received', 1, $4) RETURNING id`, [copy, to, from, at]);
  await h.db.query(`UPDATE posted_copies SET removed_at = $2 WHERE id = $1`, [copy, at]);
  return Number(r.id);
}

describe('where a copy has traveled', () => {
  it('lists each state once, oldest home first, and keeps the state the copy was posted from', async () => {
    const a = await memberIn('a', 'MT'), b = await memberIn('b', 'KS'), c = await memberIn('c', 'MT'), d = await memberIn('d', 'OH');
    const w = await h.work('Sample Wanderer');
    let copy = await h.post(a, w.isbn);
    for (const [from, to] of [[a, b], [b, c], [c, d]]) {
      await swap(copy, from, to);
      const next = await h.post(to, w.isbn);
      await linkJourney(h.db, to, w.isbn, next);
      copy = next;
    }
    // Moving house later doesn't rewrite where the copy has been.
    await h.db.query(`UPDATE member_addresses SET state = 'FL' WHERE member_id = $1`, [a]);
    const t = await feel.copyTravel(h.db, [copy, 'nonsense', -1]);
    expect(t[copy]).toEqual({ homes: 4, states: ['MT', 'KS', 'OH'] });
    expect(await feel.copyTravel(h.db, [])).toEqual({});
  });

  it('draws a tile map with every state and marks the visited ones in order', () => {
    expect(Object.keys(TILES)).toHaveLength(51);
    const svg = usMapSvg(['MT', 'KS']);
    expect(svg).toContain('aria-hidden="true"');
    expect((svg.match(/<rect[^>]*class="on"/g) || []).length).toBe(2);
    expect(statesSentence(['MT', 'KS', 'OH'])).toBe('Montana, Kansas and Ohio');
    expect(statesSentence(['NY'])).toBe('New York');
  });
});

describe('thank-you notes', () => {
  it('lets the receiver thank the sender once, after it arrives, and shows it on the sender’s card', async () => {
    const s = await memberIn('sender', 'ME'), r = await memberIn('reader', 'TX', { credits: 3 });
    const w = await h.work('Sample Thanks');
    const copy = await h.post(s, w.isbn);
    const { requestId } = await requestCopy(h.db, r, copy, T0);
    await expect(feel.sendThanks(h.db, r, requestId, 'Thank you!', T0)).rejects.toThrow(err('not_arrived'));
    await moveRequestTo(h.db, s, requestId, 'accepted', T0);
    await moveRequestTo(h.db, s, requestId, 'mailed', T0);
    await moveRequestTo(h.db, r, requestId, 'received', T0);
    await expect(feel.sendThanks(h.db, s, requestId, 'Not mine to send', T0)).rejects.toThrow(err('not_found'));
    await expect(feel.sendThanks(h.db, r, requestId, ' ', T0)).rejects.toThrow(err('note_length'));
    await feel.sendThanks(h.db, r, requestId, 'It came wrapped so nicely. Thank you!', T0);
    await expect(feel.sendThanks(h.db, r, requestId, 'Again!', T0)).rejects.toThrow(err('already_thanked'));
    expect(await h.lastMail(s, 'thank_you_note')).toEqual({ requestId });
    const mine = await feel.myThanks(h.db, s);
    expect(mine).toMatchObject({ total: 1, unread: 1, notes: [{ from: 'Sample', title: 'Sample Thanks', body: 'It came wrapped so nicely. Thank you!', unread: true }] });
    await feel.readThanks(h.db, s, T0);
    expect((await feel.myThanks(h.db, s)).unread).toBe(0);
  });

  it('closes the window after 60 days', async () => {
    const s = await memberIn('s', 'ME'), r = await memberIn('r', 'TX');
    const w = await h.work('Sample Late');
    const id = await swap(await h.post(s, w.isbn), s, r, new Date('2026-09-01T00:00:00Z'));
    await expect(feel.sendThanks(h.db, r, id, 'Better late', T0)).rejects.toThrow(err('thanks_too_late'));
  });

  it('lets the sender report a note and staff hide it, logged', async () => {
    const s = await memberIn('s', 'ME'), r = await memberIn('r', 'TX'), staff = await staffMember();
    const w = await h.work('Sample Report');
    const id = await swap(await h.post(s, w.isbn), s, r);
    const { id: noteId } = await feel.sendThanks(h.db, r, id, 'Something unkind', T0);
    await expect(feel.reportThanks(h.db, r, noteId, T0)).rejects.toThrow(err('not_found'));
    await feel.reportThanks(h.db, s, noteId, T0);
    expect(await feel.thanksQueue(h.db)).toHaveLength(1);
    await expect(feel.decideThanks(h.db, staff, noteId, true, '')).rejects.toThrow(err('note_needed'));
    await feel.decideThanks(h.db, staff, noteId, true, 'Unkind note');
    expect(await feel.thanksQueue(h.db)).toHaveLength(0);
    expect((await feel.myThanks(h.db, s)).total).toBe(0);
    const [log] = await h.db.query(`SELECT action FROM staff_actions WHERE target = $1`, [`thank note ${noteId}`]);
    expect(log.action).toBe('hide_thank_note');
  });
});

describe('the Wish Granted moment', () => {
  it('remembers how long the member wished, who is sending it, from where, and which home it will be', async () => {
    const s = await memberIn('s', 'MT'), r = await memberIn('r', 'GA', { credits: 2 });
    const w = await h.work('Sample Wish');
    await addWish(h.db, r, w.workId, new Date('2026-06-10T15:00:00Z'));
    const copy = await h.post(s, w.isbn);
    const { requestId } = await requestCopy(h.db, r, copy, T0);
    const g = await feel.grantedInfo(h.db, r, requestId, T0);
    expect(g).toMatchObject({ title: 'Sample Wish', wished: true, wishedSince: '2026-06-10', waitedDays: 183, fromState: 'MT', yourHome: 2, states: ['MT'], arrived: false, canThank: false });
    await expect(feel.grantedInfo(h.db, s, requestId, T0)).rejects.toThrow(err('not_found'));
  });
  it('knows when a book wasn’t on the Wish List', async () => {
    const s = await memberIn('s', 'MT'), r = await memberIn('r', 'GA', { credits: 2 });
    const w = await h.work('Sample Whim');
    const { requestId } = await requestCopy(h.db, r, await h.post(s, w.isbn), T0);
    expect(await feel.grantedInfo(h.db, r, requestId, T0)).toMatchObject({ wished: false, waitedDays: null });
  });
});

describe('Club Stories and Meet the Staff', () => {
  it('shows a member’s story only once the team chooses it', async () => {
    const m = await h.member('m'), staff = await staffMember();
    await expect(feel.submitStory(h.db, m, { attribution: 'Sample, Ohio', body: 'Too short' })).rejects.toThrow(err('story_length'));
    const { id } = await feel.submitStory(h.db, m, { attribution: 'Sample, Ohio', body: 'I found every book my late mother loved, one at a time, here.' }, T0);
    await expect(feel.submitStory(h.db, m, { attribution: 'Sample', body: 'Another story that is long enough to send.' })).rejects.toThrow(err('story_waiting'));
    expect(await feel.clubStories(h.db)).toEqual([]);
    expect(await feel.storyQueue(h.db)).toHaveLength(1);
    await feel.decideStory(h.db, staff, id, 'shown', '', T0);
    expect(await feel.clubStories(h.db)).toEqual([{ id, by: 'Sample, Ohio', body: 'I found every book my late mother loved, one at a time, here.' }]);
    await feel.decideStory(h.db, staff, id, 'not_shown', 'Taken down', T0);
    expect(await feel.clubStories(h.db)).toEqual([]);
  });

  it('lets staff add, change and hide profiles', async () => {
    const staff = await staffMember();
    await expect(feel.saveStaffProfile(h.db, staff, { name: 'S', role: 'x', blurb: 'short' })).rejects.toThrow(err('profile_incomplete'));
    const p = await feel.saveStaffProfile(h.db, staff, { name: 'Sample Guide', role: 'Tour Guide', kind: 'tour_guide', blurb: 'Answers questions in the forums.', since: 2011 });
    expect(p).toMatchObject({ name: 'Sample Guide', kind: 'tour_guide', since: 2011, shown: true });
    expect(await feel.staffProfiles(h.db)).toHaveLength(1);
    await feel.saveStaffProfile(h.db, staff, { ...p, shown: false });
    expect(await feel.staffProfiles(h.db)).toHaveLength(0);
    expect(await feel.staffProfiles(h.db, true)).toHaveLength(1);
    await expect(feel.saveStaffProfile(h.db, staff, { ...p, since: 1850 })).rejects.toThrow(err('bad_year'));
  });
});

describe('Your Year in Books', () => {
  it('counts the year’s books, states and longest wish, and nothing from other years', async () => {
    const me = await memberIn('me', 'NY', { credits: 5 }), a = await memberIn('a', 'CA'), b = await memberIn('b', 'TX');
    await h.db.query(`UPDATE members SET joined_on = '2024-05-01' WHERE id = $1`, [me]);
    const w1 = await h.work('Sample Mystery'), w2 = await h.work('Sample Romance'), w3 = await h.work('Sample Old');
    await h.db.query(`UPDATE works SET genre = 'Mystery' WHERE id = $1`, [w1.workId]);
    await addWish(h.db, me, w1.workId, new Date('2026-01-01T12:00:00Z'));
    const r1 = (await requestCopy(h.db, me, await h.post(a, w1.isbn), new Date('2026-03-01T12:00:00Z'))).requestId;
    await h.db.query(`UPDATE requests SET status = 'received', closed_at = '2026-03-10' WHERE id = $1`, [r1]);
    await swap(await h.post(b, w2.isbn), b, me, new Date('2026-05-01T12:00:00Z'));
    await swap(await h.post(a, w3.isbn), a, me, new Date('2025-05-01T12:00:00Z'));
    await swap(await h.post(me, w3.isbn), me, b, new Date('2026-07-01T12:00:00Z'));
    const y = await feel.yearInBooks(h.db, me, 2026, T0);
    expect(y).toMatchObject({ year: 2026, received: 2, mailed: 1, statesFrom: ['CA', 'TX'], statesTo: ['TX'], genres: [{ genre: 'Mystery', books: 1 }],
      longestWish: { title: 'Sample Mystery', days: 59 }, years: [2026, 2025, 2024] });
    expect((await feel.yearInBooks(h.db, me, 2025, T0)).received).toBe(1);
    await expect(feel.yearInBooks(h.db, me, 2031, T0)).rejects.toThrow(err('bad_year'));
  });
});

describe('seasonal banners and small helpers', () => {
  it('shows at most one banner, by date, keyed by year', () => {
    expect(seasonFor(new Date(2026, 11, 20))).toMatchObject({ id: 'year-end', key: 'year-end-2026' });
    expect(seasonFor(new Date(2027, 6, 4))).toMatchObject({ id: 'summer' });
    expect(seasonFor(new Date(2027, 1, 14))).toBeNull();
    for (const s of SEASONS) expect(s.text).not.toMatch(/unlock|level up|engagement|don’t miss/i);
  });
  it('tidies member text', () => {
    expect(cleanText('  hi\u0007 there  ', 50)).toBe('hi there');
    expect(uniqueInOrder(['A', 'B', 'A', null, 'C'])).toEqual(['A', 'B', 'C']);
    expect([0, 12, 183, 800, 731].map(waitPhrase)).toEqual(['1 day', '12 days', '6 months', '2 years and 2 months', '2 years']);
  });
  it('lists the new pages for search engines the right way', () => {
    expect(PUBLIC_PAGES).toContain('/our-story/');
    expect(ROBOTS_DISALLOW).toContain('/year-in-books');
  });
});

describe('API', () => {
  it('serves stories and travel to anyone, and refuses a thank-you note from a guest', async () => {
    const get = (p) => handle(new Request(`https://pbs.test${p}`), { db: h.db, now: T0 });
    expect((await get('/api/stories')).status).toBe(200);
    expect((await get('/api/staff-profiles')).status).toBe(200);
    expect(await (await get('/api/copies/travel?ids=1,2')).json()).toEqual({});
    const r = await handle(new Request('https://pbs.test/api/requests/1/thanks', { method: 'POST', headers: { origin: 'https://pbs.test', 'content-type': 'application/json' }, body: '{"note":"hi"}' }), { db: h.db, now: T0 });
    expect(r.status).toBe(401);
  });
});
