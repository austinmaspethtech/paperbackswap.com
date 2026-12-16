// Welcome back, reactions, photos and smilies. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as fun from '../src/server/community-fun.js';
import { withSmilies, SMILIES, REACTIONS } from '../src/lib/community-fun.js';
import { myStamps } from '../src/server/rewards.js';
import { newTopic, topic, forums } from '../src/server/community.js';
import { writeReview } from '../src/server/account.js';
import { moderate } from '../src/server/admin.js';
import { chooseSpotlight, spotlights } from '../src/server/rewards.js';
import { handle } from '../src/server/api.js';
import { existsSync } from 'node:fs';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
// A 1x1 PNG and a few bytes that only pretend to be a picture.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const NOT_AN_IMAGE = btoa('<script>alert(1)</script>');

async function staffMember() {
  const s = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [s]);
  return s;
}

describe('Welcome back', () => {
  it('thanks a paying imported member once, with a Stamp and 1 credit', async () => {
    const m = await h.member('old', { credits: 4, level: 'standard' });
    await h.db.query(`UPDATE members SET legacy_id = 1001, joined_on = '2009-03-01' WHERE id = $1`, [m]);
    expect(await fun.welcomeBack(h.db, m, T0)).toEqual({ welcomeBack: true, credits: 1 });
    expect(await fun.welcomeBack(h.db, m, T0)).toBe(null);
    expect((await h.credits(m)).credits).toBe(5);
    expect((await myStamps(h.db, m, T0)).stamps.map((s) => s.id)).toContain('welcome_back');
    expect(await fun.welcomeBackSummary(h.db, m, T0)).toMatchObject({ imported: true, since: 2009, level: 'standard', thankYouCredits: 1, balances: { credits: 5 } });
  });
  it('gives A la Carte and new members no credit, and new members nothing at all', async () => {
    const free = await h.member('free', { level: 'alacarte' });
    await h.db.query(`UPDATE members SET legacy_id = 1002 WHERE id = $1`, [free]);
    expect(await fun.welcomeBack(h.db, free, T0)).toEqual({ welcomeBack: true, credits: 0 });
    expect((await h.credits(free)).credits).toBe(0);
    const fresh = await h.member('fresh');
    expect(await fun.welcomeBack(h.db, fresh, T0)).toBe(null);
    expect(await fun.welcomeBackSummary(h.db, fresh, T0)).toEqual({ imported: false });
  });
});

describe('Welcome back end date', () => {
  it('ends the credit 90 days after launch, or on the day staff set; the Stamp never ends', async () => {
    const staff = await staffMember();
    expect((await fun.welcomeBackWindow(h.db)).until).toBe(null);
    await h.db.query(`INSERT INTO site_flags (name, set_at, note) VALUES ('sample_removed', '2027-01-01T12:00:00Z', 'Sample launch')`);
    expect((await fun.welcomeBackWindow(h.db)).until).toBe('2027-04-01');
    const late = await h.member('late', { level: 'standard' });
    await h.db.query(`UPDATE members SET legacy_id = 2001 WHERE id = $1`, [late]);
    expect(await fun.welcomeBack(h.db, late, new Date('2027-04-02T12:00:00Z'))).toEqual({ welcomeBack: true, credits: 0 });
    await expect(fun.setWelcomeBackUntil(h.db, staff, '2027-05-01', '')).rejects.toEqual(err('note_needed'));
    await expect(fun.setWelcomeBackUntil(h.db, staff, 'May 1', 'Sample note')).rejects.toEqual(err('bad_date'));
    expect(await fun.setWelcomeBackUntil(h.db, staff, '2027-05-01', 'Sample: extended')).toMatchObject({ until: '2027-05-01', setByStaff: true });
    const later = await h.member('later', { level: 'limited' });
    await h.db.query(`UPDATE members SET legacy_id = 2002 WHERE id = $1`, [later]);
    expect(await fun.welcomeBack(h.db, later, new Date('2027-04-20T12:00:00Z'))).toEqual({ welcomeBack: true, credits: 1 });
    expect((await fun.setWelcomeBackUntil(h.db, staff, '', 'Sample: back to default')).until).toBe('2027-04-01');
  });
});

describe('Reactions', () => {
  it('adds, counts and takes back reactions on posts and reviews', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    const { topicId, postId } = await newTopic(h.db, a, 'reading', 'Sample topic', 'Sample first post here.', T0);
    expect(postId).toBeGreaterThan(0);
    await fun.react(h.db, b, 'post', postId, 'love', true, T0);
    await fun.react(h.db, b, 'post', postId, 'love', true, T0); // twice is once
    await expect(fun.react(h.db, a, 'post', postId, 'love', true, T0)).rejects.toEqual(err('own_post'));
    const c = await h.member('c');
    const r = await fun.react(h.db, c, 'post', postId, 'love', true, T0);
    expect(r).toEqual({ counts: { love: 2 }, mine: ['love'] });
    expect((await fun.reactionsFor(h.db, 'post', [postId], b))[postId].mine).toEqual(['love']);
    await fun.react(h.db, b, 'post', postId, 'love', false, T0);
    expect((await fun.reactionsFor(h.db, 'post', [postId]))[postId].counts.love).toBe(1);
    await expect(fun.react(h.db, b, 'post', postId, 'angry', true, T0)).rejects.toEqual(err('bad_request'));
    await expect(fun.react(h.db, b, 'post', 9999, 'like', true, T0)).rejects.toEqual(err('not_found'));
    const { workId } = await h.work('Sample Reviewed');
    await writeReview(h.db, a, workId, { rating: 4, body: 'Sample review body.' }, T0);
    const [{ id }] = await h.db.query(`SELECT id FROM reviews`);
    expect((await fun.react(h.db, b, 'review', Number(id), 'books', true, T0)).counts).toEqual({ books: 1 });
    await expect(fun.react(h.db, a, 'review', Number(id), 'books', true, T0)).rejects.toEqual(err('own_review'));
    expect(topicId).toBeGreaterThan(0);
  });
});

describe('Photos', () => {
  it('holds a member’s photo for the team, then shows it to everyone once approved', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    const staff = await staffMember();
    const { topicId, postId } = await newTopic(h.db, a, 'reading', 'Sample photo topic', 'My reading nook.', T0);
    await expect(fun.addPostPhoto(h.db, b, postId, { data: PNG }, T0)).rejects.toEqual(err('not_yours'));
    await expect(fun.addPostPhoto(h.db, a, postId, { data: NOT_AN_IMAGE }, T0)).rejects.toEqual(err('bad_photo'));
    const { photoId } = await fun.addPostPhoto(h.db, a, postId, { data: 'data:image/png;base64,' + PNG, alt: 'Sample: a chair by a window' }, T0);
    await expect(fun.photoFile(h.db, photoId, { id: b })).rejects.toEqual(err('not_found'));
    expect((await fun.photoFile(h.db, photoId, { id: a })).mime).toBe('image/png');
    expect(await fun.photosForPosts(h.db, [postId], { id: b })).toEqual({});
    expect((await fun.photoQueue(h.db))[0]).toMatchObject({ id: photoId, topicId });
    await fun.reviewPhoto(h.db, staff, photoId, 'approved', '', T0);
    expect((await fun.photoFile(h.db, photoId, null)).public).toBe(true);
    expect((await fun.photosForPosts(h.db, [postId], null))[postId][0]).toMatchObject({ status: 'approved', alt: 'Sample: a chair by a window' });
    // Hiding the post hides its photo too.
    await moderate(h.db, staff, 'post', postId, true, 'Sample moderation');
    await expect(fun.photoFile(h.db, photoId, null)).rejects.toEqual(err('not_found'));
    await expect(fun.reviewPhoto(h.db, staff, photoId, 'removed', '', T0)).rejects.toEqual(err('note_needed'));
  });
  it('limits photos to 3 a post', async () => {
    const a = await h.member('a');
    const { postId } = await newTopic(h.db, a, 'reading', 'Sample photos', 'Three is plenty.', T0);
    for (let i = 0; i < 3; i++) await fun.addPostPhoto(h.db, a, postId, { data: PNG }, T0);
    await expect(fun.addPostPhoto(h.db, a, postId, { data: PNG }, T0)).rejects.toEqual(err('too_many_photos'));
  });
  it('lets staff add a picture to a chosen spotlight', async () => {
    const staff = await staffMember();
    const { workId } = await h.work('Sample Spotlight Book');
    await expect(fun.spotlightPhoto(h.db, staff, 'book_week', '2026-12-07', { data: PNG, alt: 'Sample cover' }, T0)).rejects.toEqual(err('choose_first'));
    await chooseSpotlight(h.db, staff, { kind: 'book_week', id: workId, note: 'A staff pick.' }, T0);
    await expect(fun.spotlightPhoto(h.db, staff, 'book_week', '2026-12-07', { data: PNG }, T0)).rejects.toEqual(err('alt_needed'));
    const { photoId } = await fun.spotlightPhoto(h.db, staff, 'book_week', '2026-12-07', { data: PNG, alt: 'Sample cover' }, T0);
    expect((await spotlights(h.db, T0)).bookOfWeek.photoId).toBe(photoId);
  });
});

describe('Photo metadata', () => {
  const bytes = (...xs) => Uint8Array.from(xs.flat());
  const ascii = (t) => [...t].map((c) => c.charCodeAt(0));
  const has = (b, t) => Buffer.from(b).includes(Buffer.from(t));
  it('takes location and camera details out of JPEG, PNG and WebP files', () => {
    const exif = ascii('Exif\0\0GPS 40.7N 74.0W');
    const app1 = [0xff, 0xe1, 0, exif.length + 2, ...exif];
    const app0 = [0xff, 0xe0, 0, 7, ...ascii('JFIF\0')];
    const com = [0xff, 0xfe, 0, 8, ...ascii('secret')];
    const jpeg = bytes([0xff, 0xd8], app0, app1, com, [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
    const j = fun.stripMetadata('image/jpeg', jpeg);
    expect(has(j, 'GPS')).toBe(false);
    expect(has(j, 'secret')).toBe(false);
    expect(has(j, 'JFIF')).toBe(true);
    expect([...j.slice(-2)]).toEqual([0xff, 0xd9]);

    const png = Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0));
    const text = [0, 0, 0, 12, ...ascii('tEXtGPS 40.7N 74'), 0, 0, 0, 0];
    const withText = bytes([...png.slice(0, 33)], text, [...png.slice(33)]);
    const p = fun.stripMetadata('image/png', withText);
    expect(has(p, 'GPS')).toBe(false);
    expect(p.length).toBe(png.length);

    const vp8x = [...ascii('VP8X'), 10, 0, 0, 0, 0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const exifChunk = [...ascii('EXIF'), 8, 0, 0, 0, ...ascii('GPS 40.7')];
    const img = [...ascii('VP8 '), 4, 0, 0, 0, 1, 2, 3, 4];
    const body = [...ascii('WEBP'), ...vp8x, ...exifChunk, ...img];
    const size = body.length;
    const webp = bytes(ascii('RIFF'), [size & 255, size >> 8, 0, 0], body);
    const w = fun.stripMetadata('image/webp', webp);
    expect(has(w, 'GPS')).toBe(false);
    expect(w[20] & 0x0c).toBe(0);
    expect(w[4] | (w[5] << 8)).toBe(w.length - 8);
    expect(fun.stripMetadata('image/jpeg', bytes([0xff, 0xd8, 0x00, 0x00]))).toBe(null);
  });
});

describe('Smilies and the Member Blogs forum', () => {
  it('turns known :codes: into pictures and leaves the rest alone', () => {
    expect(withSmilies('Hello :wave: and :nope:', '/')).toBe('Hello <img class="smilie" src="/smilies/wave.svg" alt="Bookworm waving" title="Bookworm waving" width="40" height="40"> and :nope:');
    for (const s of SMILIES) expect(existsSync(new URL(`../public/smilies/${s.id}.svg`, import.meta.url))).toBe(true);
    expect(REACTIONS.length).toBe(6);
  });
  it('has a Member Blogs forum, and topics carry reactions and photos through the API', async () => {
    expect((await forums(h.db)).map((f) => f.slug)).toContain('blogs');
    const a = await h.member('a');
    const { topicId, postId } = await newTopic(h.db, a, 'blogs', 'Sample: my year in books', 'Sample blog post.', T0);
    await fun.react(h.db, await h.member('b'), 'post', postId, 'books', true, T0);
    const res = await handle(new Request(`https://pbs.example.test/api/topics/${topicId}`), { db: h.db, now: T0 });
    const t = await res.json();
    expect(t.posts[0]).toMatchObject({ reactions: { counts: { books: 1 } }, photos: [] });
    expect((await topic(h.db, topicId)).title).toBe('Sample: my year in books');
  });
});
