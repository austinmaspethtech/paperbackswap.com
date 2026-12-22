// The club, grown up: page tips, kudos, standing, new Stamps, the thank-you credit, the mug list, the
// Guestbook, the Album, hauls, videos, Book Clubs, Gatherings, Home extras, Members like you. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as life from '../src/server/club-life.js';
import { myStamps, standingOf } from '../src/server/rewards.js';
import { addWish, requestCopy } from '../src/server/club.js';
import { youtubeId, greeting, anniversaryYears, HOME_STATS, TIPS } from '../src/lib/club-life.js';
import { STANDING_THANKS } from '../src/lib/rewards.js';
import * as regions from '../src/lib/regions.js';

const T0 = new Date('2026-12-10T15:00:00Z');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let h;
let wn = 0;
beforeEach(async () => { h = await freshDb(); wn = 0; });
const err = (code) => expect.objectContaining({ code });

async function member(name, { old = true, nickname = true, ...o } = {}) {
  const id = await h.member(name, o);
  await h.db.query(`UPDATE members SET nickname = $2, joined_on = $3 WHERE id = $1`, [id, nickname ? `Sample${name}` : null, old ? '2020-01-01' : '2026-12-01']);
  await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample St', 'Sampleton', 'OH', '00000')`, [id]);
  return id;
}
async function staff() { const s = await member('staff'); await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [s]); return s; }
/** A finished swap from -> to, optionally with an "extra great job". */
async function swap(from, to, { greatJob = false, at = T0 } = {}) {
  const w = await h.work(`Sample Swap ${++wn}`);
  const c = await h.post(from, w.isbn);
  const [r] = await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, closed_at, great_job) VALUES ($1, $2, $3, 'received', 1, $4, $5) RETURNING id`, [c, to, from, at, greatJob]);
  return { requestId: Number(r.id), workId: w.workId };
}

describe('pure helpers', () => {
  it('reads YouTube links and nothing else', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubeId('https://www.youtube.com/watch?v=<script>')).toBeNull();
  });
  it('greets by the time of day and spots anniversaries', () => {
    expect(greeting(new Date(2026, 0, 1, 8))).toBe('Good morning');
    expect(greeting(new Date(2026, 0, 1, 20))).toBe('Good evening');
    expect(anniversaryYears('2016-12-16', new Date(2026, 11, 16))).toBe(10);
    expect(anniversaryYears('2016-12-15', new Date(2026, 11, 16))).toBe(0);
    expect(HOME_STATS.map((s) => s.value)).toEqual(['$82M', '656K+', '10K+']);
    for (const t of Object.values(TIPS)) expect(t).not.toMatch(/unlock|level up|engagement/i);
  });
});

describe('page tips', () => {
  it('are on for new members and off for members from the old site, until they choose', async () => {
    const fresh = await member('new'), old = await member('old');
    await h.db.query(`UPDATE members SET legacy_id = 77 WHERE id = $1`, [old]);
    expect(await life.pageTips(h.db, fresh)).toEqual({ on: true, chosen: false });
    expect(await life.pageTips(h.db, old)).toEqual({ on: false, chosen: false });
    expect(await life.setPageTips(h.db, old, true)).toEqual({ on: true, chosen: true });
  });
});

describe('kudos and standing', () => {
  it('lets established members tip their hat once a year, never to themselves', async () => {
    const a = await member('a'), b = await member('b'), newbie = await member('n', { old: false });
    await swap(a, b);
    await expect(life.giveKudos(h.db, a, 'Samplea', '', T0)).rejects.toThrow(err('own_kudos'));
    await expect(life.giveKudos(h.db, newbie, 'Samplea', '', T0)).rejects.toThrow(err('not_established'));
    await life.giveKudos(h.db, b, 'Samplea', 'Lovely wrapping', T0);
    await expect(life.giveKudos(h.db, b, 'Samplea', '', T0)).rejects.toThrow(err('kudos_given'));
  });

  it('counts different people, not clicks, and needs real swaps', async () => {
    const star = await member('star');
    const fans = [];
    for (let i = 0; i < 3; i++) fans.push(await member(`fan${i}`));
    for (const f of fans) await swap(star, f, { greatJob: true });
    for (let i = 0; i < 2; i++) await swap(star, fans[0]);
    expect(await standingOf(h.db, star, T0)).toMatchObject({ name: 'Friend of the Club', swaps: 5, people: 3 });
    // The same fan thanking again in every way still counts once.
    await life.giveKudos(h.db, fans[0], 'Samplestar', '', T0);
    expect((await standingOf(h.db, star, T0)).people).toBe(3);
    const stamps = (await myStamps(h.db, star, T0)).stamps.map((s) => s.id);
    expect(stamps).toContain('mailed_1');
    expect(stamps).not.toContain('great_job_10');
  });
});

describe('new Stamps', () => {
  it('gives Most Wanted, Long-Awaited Wish and First Post for the swaps that mean the most', async () => {
    const s = await member('sender'), r = await member('reader', { credits: 3 });
    const w = await h.work('Sample Long Wait');
    for (let i = 0; i < 3; i++) await addWish(h.db, await member(`w${i}`), w.workId, new Date('2024-01-01T00:00:00Z'));
    await addWish(h.db, r, w.workId, new Date('2024-06-01T00:00:00Z'));
    const copy = await h.post(s, w.isbn);
    const { requestId } = await requestCopy(h.db, r, copy, T0);
    await h.db.query(`UPDATE requests SET status = 'received', closed_at = $2 WHERE id = $1`, [requestId, T0]);
    const mine = await myStamps(h.db, s, T0);
    const ids = mine.stamps.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['top_wished_1', 'long_wish_1', 'first_post']));
    expect(mine.stamps.find((x) => x.id === 'long_wish_1')).toMatchObject({ place: 'Rare Books Room', on: '2026-12-10' });
  });
});

describe('the standing thank-you credit and the mug list', () => {
  it('is given by staff only to top standing, once a year, capped each month', async () => {
    const st = await staff(), m = await member('m');
    await expect(life.giveStandingThanks(h.db, st, m, 'Thank you', T0)).rejects.toThrow(err('not_eligible'));
    expect((await life.standingThanksList(h.db, T0)).perMonth).toBe(STANDING_THANKS.perMonth);
  });
  it('lists long-time members only when staff turn it on, and never twice', async () => {
    const st = await staff(), m = await member('m');
    await h.db.query(`UPDATE members SET joined_on = '2010-01-01' WHERE id = $1`, [m]);
    expect((await life.mugList(h.db, T0)).on).toBe(false);
    await life.setMugList(h.db, st, true, 'Starting the mugs');
    expect((await life.mugList(h.db, T0)).members.map((x) => x.memberId)).toEqual([m]);
    await life.markMugSent(h.db, st, m, 'Mailed Dec 10', T0);
    await expect(life.markMugSent(h.db, st, m, '', T0)).rejects.toThrow(err('already_given'));
    expect((await life.mugList(h.db, T0)).members).toEqual([]);
  });
});

describe('Guestbook, Album and hauls', () => {
  it('takes one Guestbook line a day, and staff can hide a reported one', async () => {
    const a = await member('a'), st = await staff();
    const { id } = await life.signGuestbook(h.db, a, 'Hello from Ohio! Happy to be here.', T0);
    await expect(life.signGuestbook(h.db, a, 'Again', T0)).rejects.toThrow(err('guestbook_once'));
    expect((await life.guestbook(h.db))[0]).toMatchObject({ by: 'Samplea', state: 'OH' });
    await life.reportGuestbook(h.db, st, id, T0);
    await life.decideGuestbook(h.db, st, id, true, 'Off topic');
    expect(await life.guestbook(h.db)).toEqual([]);
  });
  it('holds album photos for staff and asks for consent when people are shown', async () => {
    const a = await member('a');
    await expect(life.addAlbumPhoto(h.db, a, { data: PNG, alt: 'Our book club', people: 'yes' }, T0)).rejects.toThrow(err('consent_needed'));
    await life.addAlbumPhoto(h.db, a, { data: PNG, alt: 'My reading nook', people: 'no' }, T0);
    expect(await life.album(h.db)).toEqual([]);
    await h.db.query(`UPDATE photos SET status = 'approved', reviewed_at = now()`);
    expect((await life.album(h.db))[0]).toMatchObject({ alt: 'My reading nook', kind: 'album', by: 'Samplea' });
  });
  it('links a Mailbox Day haul only to books the member really received', async () => {
    const s = await member('s'), r = await member('r');
    const { workId } = await swap(s, r);
    const other = await h.work('Sample Not Received');
    const { haulId } = await life.postHaul(h.db, r, { caption: 'Mailbox Day!', workIds: [workId, other.workId], photos: [{ data: PNG, alt: 'Three paperbacks' }] }, T0);
    expect((await life.haulCandidates(h.db, r, T0)).map((x) => x.workId)).toEqual([workId]);
    await h.db.query(`UPDATE photos SET status = 'approved', reviewed_at = now() WHERE haul_id = $1`, [haulId]);
    const [haul] = await life.hauls(h.db);
    expect(haul.books.map((b) => b.title)).toEqual(['Sample Swap 1']);
    expect((await myStamps(h.db, r, T0)).stamps.map((x) => x.id)).toContain('haul_1');
  });
});

describe('Member Videos and Creators', () => {
  it('takes only the member’s own YouTube videos, shown after staff say so', async () => {
    const a = await member('a'), st = await staff();
    await expect(life.submitVideo(h.db, a, { url: 'https://example.com/v', title: 'Haul', mine: true })).rejects.toThrow(err('bad_video'));
    await expect(life.submitVideo(h.db, a, { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Haul', mine: false })).rejects.toThrow(err('own_video_only'));
    const { id } = await life.submitVideo(h.db, a, { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'My PBS haul', mine: true }, T0);
    expect(await life.videos(h.db)).toEqual([]);
    await life.decideVideo(h.db, st, id, 'shown', '', T0);
    expect((await life.videos(h.db))[0]).toMatchObject({ youtubeId: 'dQw4w9WgXcQ', by: 'Samplea' });
    expect(await life.creators(h.db)).toEqual([]);
    await life.setCreator(h.db, a, true);
    expect((await life.creators(h.db))[0]).toMatchObject({ nickname: 'Samplea', videos: 1 });
  });
});

describe('Book Clubs and Gatherings', () => {
  it('lets members join a Book Club', async () => {
    const a = await member('a');
    expect((await life.clubGroups(h.db)).length).toBe(6);
    await life.joinGroup(h.db, a, 'club-mysteries');
    expect((await life.clubGroups(h.db, a)).find((g) => g.slug === 'club-mysteries')).toMatchObject({ members: 1, joined: true });
  });
  it('takes gatherings in public places only, shown after staff say so, with RSVPs and photos after', async () => {
    const host = await member('host'), guest = await member('guest'), st = await staff();
    const when = '2027-01-15T23:00:00Z';
    const base = { title: 'Sample cozy mystery meetup', venue: 'Sample Public Library', city: 'Sampleton', state: 'oh', startsAt: when };
    await expect(life.proposeGathering(h.db, host, base, T0)).rejects.toThrow(err('public_place_only'));
    await expect(life.proposeGathering(h.db, host, { ...base, publicPlace: true, venue: '123 Elm Street' }, T0)).rejects.toThrow(err('venue_name_only'));
    const { id } = await life.proposeGathering(h.db, host, { ...base, publicPlace: true }, T0);
    expect(await life.gatherings(h.db, null, T0)).toEqual([]);
    await life.decideGathering(h.db, st, id, 'shown', 'Looks good');
    await life.rsvp(h.db, guest, id, true, T0);
    expect((await life.gatherings(h.db, guest, T0))[0]).toMatchObject({ state: 'OH', going: 1, rsvp: true });
    await expect(life.addGatheringPhoto(h.db, guest, id, { data: PNG, alt: 'Us' }, T0)).rejects.toThrow(err('gathering_not_yet'));
    const after = new Date('2027-01-16T12:00:00Z');
    await life.addGatheringPhoto(h.db, guest, id, { data: PNG, alt: 'Our table of books', people: 'yes', peopleOk: true }, after);
    const stranger = await member('x');
    await expect(life.addGatheringPhoto(h.db, stranger, id, { data: PNG, alt: 'Us' }, after)).rejects.toThrow(err('not_yours'));
  });
});

describe('Home extras and Members like you', () => {
  it('shows the community figures (staff can change them), members here now and On this day', async () => {
    const st = await staff(), a = await member('a'), b = await member('b');
    await swap(a, b, { at: new Date('2025-12-10T12:00:00Z') });
    await life.touchSeen(h.db, a, T0);
    const x = await life.homeStats(h.db, T0);
    expect(x).toMatchObject({ swapped: 1, hereNow: 1 });
    expect(x.stats[0]).toMatchObject({ id: 'savings', value: '$82M' });
    await life.setHomeStat(h.db, st, 'savings', '$83M', 'New figure from Austin');
    expect((await life.homeStats(h.db, T0)).stats[0].value).toBe('$83M');
    expect(await life.onThisDay(h.db, T0)).toEqual([{ year: 2025, books: 1, title: 'Sample Swap 1' }]);
  });
  it('suggests members who loved the same books, if they show their page', async () => {
    const me = await member('me'), twin = await member('twin'), shy = await member('shy');
    const ws = [await h.work('Sample A'), await h.work('Sample B')];
    for (const w of ws) for (const [m, r] of [[me, 5], [twin, 4], [shy, 5]]) await h.db.query(`INSERT INTO reviews (work_id, member_id, rating) VALUES ($1, $2, $3)`, [w.workId, m, r]);
    await h.db.query(`UPDATE members SET profile_public = true WHERE id = $1`, [twin]);
    const like = await life.membersLikeYou(h.db, me);
    expect(like.members).toEqual([expect.objectContaining({ nickname: 'Sampletwin', shared: 2 })]);
  });
});

describe('Haul of the Week', () => {
  it('shows the newest haul this week, or the staff pick', async () => {
    const s = await member('s'), r = await member('r'), st = await staff();
    await swap(s, r);
    const { haulId } = await life.postHaul(h.db, r, { caption: 'Mailbox Day!', photos: [{ data: PNG, alt: 'Books' }] }, T0);
    expect(await life.haulOfWeek(h.db, T0)).toBeNull();
    await h.db.query(`UPDATE photos SET status = 'approved', reviewed_at = now()`);
    await h.db.query(`UPDATE hauls SET created_at = $1`, [T0]);
    expect((await life.haulOfWeek(h.db, T0))).toMatchObject({ id: haulId, chosen: false });
    await life.chooseHaulOfWeek(h.db, st, haulId, 'Such a stack!', T0);
    expect((await life.haulOfWeek(h.db, T0))).toMatchObject({ id: haulId, chosen: true, note: 'Such a stack!' });
  });
});

describe('the club map (Liese, Dec 16)', () => {
  const setState = (id, st) => h.db.query(`UPDATE member_addresses SET state = $2 WHERE member_id = $1`, [id, st]);
  it('lights up states sent to and received from, kept as they were on the day', async () => {
    const { clubMap } = await import('../src/server/feeling.js');
    const me = await member('mapper');
    const readers = [];
    for (const st of ['NY', 'CA', 'TX', 'AE']) { const r = await member(`r${st}`); await setState(r, st); readers.push(r); await swap(me, r); }
    const far = await member('far'); await setState(far, 'MT');
    await swap(far, me);
    await setState(readers[0], 'FL'); // moving later doesn't redraw the map
    const m = await clubMap(h.db, me);
    expect(m.sent.map((x) => x.state).sort()).toEqual(['AE', 'CA', 'NY', 'TX']);
    expect(m.sentStates).toBe(3);
    expect(m.received).toEqual([{ state: 'MT', books: 1, list: [{ title: 'Sample Swap 5', isbn: expect.any(String) }] }]);
    expect(m.home).toBe('OH');
    const mine = await myStamps(h.db, me, T0);
    expect(mine.stats.statesSent).toBe(3);
    expect(mine.stats.statesReceived).toBe(1);
    expect(mine.stamps.map((s) => s.id)).toContain('states_beyond_1');
  });
  it('gives Ten States Reached at 10 states, with a date', async () => {
    const me = await member('ten');
    const states = ['NY', 'CA', 'TX', 'FL', 'WA', 'IL', 'GA', 'AZ', 'MN', 'ME'];
    for (const st of states) { const r = await member(`t${st}`); await setState(r, st); await swap(me, r); }
    const mine = await myStamps(h.db, me, T0);
    const s = mine.stamps.find((x) => x.id === 'states_sent_10');
    expect(s).toBeTruthy();
    expect(s.place).toBe('Map Room');
    expect(s.on).toBe('2026-12-10');
    expect(mine.stamps.find((x) => x.id === 'states_sent_25')).toBeFalsy();
  });
});

describe('swap photos, Happy Swaps and the Live Swap Map (Austin, Dec 16)', () => {
  const setState = (id, st) => h.db.query(`UPDATE member_addresses SET state = $2 WHERE member_id = $1`, [id, st]);
  it('lets the reader add "it arrived" and the sender "dropping it off", held for staff, shared only if chosen', async () => {
    const sender = await member('snd'), reader = await member('rdr'), other = await member('oth');
    const { requestId } = await swap(sender, reader);
    const a = await life.addSwapPhoto(h.db, reader, requestId, { data: PNG, alt: 'Sample book on a porch', share: true }, T0);
    expect(a.kind).toBe('arrived');
    const d = await life.addSwapPhoto(h.db, sender, requestId, { data: PNG, alt: 'Sample package at the post office' }, T0);
    expect(d.kind).toBe('dropoff');
    await expect(life.addSwapPhoto(h.db, other, requestId, { data: PNG, alt: 'Not mine' }, T0)).rejects.toThrow(err('not_found'));
    expect((await life.swapPhotos(h.db, sender, requestId)).photos.map((p) => p.kind)).toEqual(['dropoff']); // the reader's is still waiting
    expect(await life.happySwaps(h.db)).toEqual([]);
    await h.db.query(`UPDATE photos SET status = 'approved', reviewed_at = $1`, [T0]);
    expect((await life.swapPhotos(h.db, sender, requestId)).photos).toHaveLength(2);
    const feed = await life.happySwaps(h.db);
    expect(feed.map((p) => p.kind)).toEqual(['arrived']); // the sender didn't choose to share
    await life.setSwapMapChoice(h.db, sender, false);
    expect(await life.happySwaps(h.db)).toEqual([]); // either member leaving the map hides it
  });
  it('shows swaps by state only, hours late, and leaves out members who said no', async () => {
    const a = await member('ma'), b = await member('mb'), c = await member('mc');
    await setState(a, 'MT'); await setState(b, 'NY'); await setState(c, 'TX');
    const w1 = await h.work('Sample Live 1'), w2 = await h.work('Sample Live 2');
    const c1 = await h.post(a, w1.isbn), c2 = await h.post(a, w2.isbn);
    const at = new Date(T0.getTime() - 5 * 36e5), recent = new Date(T0.getTime() - 3600e3);
    await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, mailed_at) VALUES ($1, $2, $3, 'mailed', 1, $4)`, [c1, b, a, at]);
    await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, mailed_at) VALUES ($1, $2, $3, 'mailed', 1, $4)`, [c2, c, a, recent]);
    const m = await life.liveSwapMap(h.db, T0);
    expect(m.flows).toEqual([{ kind: 'mailed', from: 'MT', to: 'NY', books: 1 }]); // the last hour isn't shown yet
    expect(JSON.stringify(m)).not.toMatch(/Sample(ma|mb)/);
    await life.setSwapMapChoice(h.db, b, false);
    expect((await life.liveSwapMap(h.db, T0)).flows).toEqual([]);
  });
});

describe('Unique Wish Stamp (Liese, Dec 16)', () => {
  it('counts a mailed book that only one or two members were wishing for', async () => {
    const sender = await member('uw-s'), reader = await member('uw-r'), other = await member('uw-o');
    const rare = await h.work('Sample Rare Wish'), common = await h.work('Sample Common Wish');
    await addWish(h.db, reader, rare.workId);
    for (const m of [reader, other, await member('uw-3')]) await addWish(h.db, m, common.workId);
    for (const w of [rare, common]) {
      const c = await h.post(sender, w.isbn);
      await h.db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, closed_at) VALUES ($1, $2, $3, 'received', 1, $4)`, [c, reader, sender, T0]);
    }
    const mine = await myStamps(h.db, sender, T0);
    expect(mine.stats.uniqueWishes).toBe(1);
    expect(mine.stamps.map((s) => s.id)).toContain('unique_wish_1');
  });
});

describe('active members by region', () => {
  const { regionOf, regionSummary, MIN_SHOWN } = regions;
  it('puts every state in one of the 11 regions', () => {
    expect(regionOf('ME')).toBe(1); expect(regionOf('NY')).toBe(2); expect(regionOf('DC')).toBe(3); expect(regionOf('FL')).toBe(4);
    expect(regionOf('OH')).toBe(5); expect(regionOf('TX')).toBe(6); expect(regionOf('MO')).toBe(7); expect(regionOf('CO')).toBe(8);
    expect(regionOf('HI')).toBe(9); expect(regionOf('AK')).toBe(10); expect(regionOf('PR')).toBe(11); expect(regionOf('AE')).toBe(11); expect(regionOf(null)).toBe(11);
  });
  it('leaves out a count under 25, drops it from the total, and never makes it the most active', () => {
    const s = regionSummary({ 1: 24, 2: 25, 3: 100 }, { 1: 50, 2: 6, 3: 2 });
    expect(s.total).toBe(125); // the shown regions only: total minus shown can't expose region 1
    expect(s.regions[0]).toMatchObject({ shown: false, members: null });
    expect(s.regions[1].members).toBe(MIN_SHOWN);
    expect(s.mostActive).toMatchObject({ id: 2, swaps: 6 });
    expect(JSON.stringify(s)).not.toMatch(/"members":24|swaps":50/);
    expect(s.regions.every((g) => !('swaps' in g))).toBe(true);
    expect(regionSummary({ 2: 30 }, { 2: 4 }).mostActive).toBeNull(); // under 5 books: nobody is named
  });
  it('counts active, recently seen members by home state, and swaps up to the delayed hour', async () => {
    const mk = async (name, state, seen) => {
      const id = await member(name);
      await h.db.query(`UPDATE member_addresses SET state = $2 WHERE member_id = $1`, [id, state]);
      await h.db.query(`UPDATE members SET last_seen_at = $2 WHERE id = $1`, [id, seen]);
      return id;
    };
    const fresh = new Date(T0.getTime() - 864e5), stale = new Date(T0.getTime() - 200 * 864e5);
    const ma = [];
    for (let i = 0; i < 4; i++) ma.push(await mk(`ma${i}`, 'MA', fresh));
    await mk('old', 'MA', stale);
    const tx = await mk('tx', 'TX', fresh);
    const closed = await mk('closed', 'MA', fresh);
    await h.db.query(`UPDATE members SET status = 'closed' WHERE id = $1`, [closed]);
    const hidden = await mk('hid', 'MA', fresh);
    await h.db.query(`UPDATE members SET swap_map_hidden = true WHERE id = $1`, [hidden]);
    const day = (n) => new Date(T0.getTime() - n * 864e5);
    await swap(ma[0], ma[1], { at: day(2) });            // counts
    await swap(ma[2], ma[3], { at: day(3) });            // counts
    await swap(ma[0], hidden, { at: day(2) });           // receiver left the map: leaves out
    await swap(hidden, ma[0], { at: day(2) });           // sender left the map: leaves out
    await swap(ma[1], ma[2], { at: day(40) });           // last month: leaves out
    await swap(ma[1], ma[3], { at: new Date(T0.getTime() - 3600e3) }); // inside the delay: leaves out
    const r = await life.activeMemberRegions(h.db, T0, { min: 4, minSwaps: 1 });
    expect(r.total).toBe(5); // 5 MA members (4 + hidden), TX has 1 and is under the floor
    expect(r.regions.find((g) => g.id === 1)).toMatchObject({ shown: true, members: 5 });
    expect(r.regions.find((g) => g.id === 6)).toMatchObject({ shown: false, members: null });
    expect(r.mostActive).toMatchObject({ id: 1, swaps: 2 });
    expect(JSON.stringify(r)).not.toMatch(/sex|gender|\bage\b/i);
    void tx;
  });
  it('draws the map with a tag for each of the 10 mapped regions', () => {
    const svg = regions.regionMapSvg(regionSummary({ 1: 100, 2: 50 }));
    expect((svg.match(/class="region-tag"/g) || []).length).toBe(10);
    expect(svg).toContain('count not shown');
  });
});
