// C28 Staff Desk tools: notes, volunteer roles, book data edit and merge, moderating from the post,
// Market shipping, the Box-O-Books desk and reports. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as tools from '../src/server/staff-tools.js';
import { newTopic, reply, topic } from '../src/server/community.js';
import { addMarketItem, buyMarketItem, settleMarketOrder, myMarketOrders } from '../src/server/services.js';
import { lookupBook } from '../src/server/metadata.js';

const NOW = new Date('2026-12-16T15:00:00Z');
let h, staff, rosa, sam;
beforeEach(async () => {
  h = await freshDb();
  staff = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
  rosa = await h.member('rosa', { moneyCents: 5000 });
  sam = await h.member('sam');
});
const lastLog = async () => (await h.db.query(`SELECT * FROM staff_actions ORDER BY id DESC LIMIT 1`))[0];

describe('notes on a member', () => {
  it('staff add, list (pinned first) and remove notes', async () => {
    await tools.addMemberNote(h.db, staff, rosa, 'Sample: called about the lost book, very kind.', false, NOW);
    const { noteId } = await tools.addMemberNote(h.db, staff, rosa, 'Sample: prefers email.', true, NOW);
    const notes = await tools.memberNotes(h.db, rosa);
    expect(notes.map((n) => n.body)).toEqual(['Sample: prefers email.', 'Sample: called about the lost book, very kind.']);
    expect(notes[0]).toMatchObject({ pinned: true, by: 'Sample' });
    await expect(tools.addMemberNote(h.db, staff, rosa, 'no', false, NOW)).rejects.toThrow('too_short');
    await tools.removeMemberNote(h.db, staff, noteId, NOW);
    expect(await tools.memberNotes(h.db, rosa)).toHaveLength(1);
    expect((await lastLog()).action).toBe('remove_note');
  });
});

describe('volunteer roles', () => {
  it('gives and ends roles with a reason; Tour Guides are listed publicly', async () => {
    await expect(tools.setRole(h.db, staff, rosa, 'tour_guide', true, '', NOW)).rejects.toThrow('note_needed');
    await expect(tools.setRole(h.db, staff, rosa, 'boss', true, 'Sample reason', NOW)).rejects.toThrow('bad_request');
    await tools.setRole(h.db, staff, rosa, 'tour_guide', true, 'Sample: helps new members', NOW);
    await tools.setRole(h.db, staff, sam, 'book_data', true, 'Sample: fixes titles', NOW);
    expect(await tools.rolesOf(h.db, rosa)).toEqual({ staff: false, roles: ['tour_guide'] });
    expect(await tools.tourGuides(h.db)).toEqual([{ nickname: 'Sample', since: '2026-12-16' }]);
    await tools.setRole(h.db, staff, rosa, 'tour_guide', false, 'Sample: stepped down', NOW);
    expect((await tools.rolesOf(h.db, rosa)).roles).toEqual([]);
    expect((await lastLog()).action).toBe('end_role');
  });
});

describe('moderating from the post itself', () => {
  it('staff hide any post; Game Moderators only in Games; members never', async () => {
    const hello = await newTopic(h.db, rosa, 'hello', 'Sample hello', 'Sample: hi all', NOW);
    const games = await newTopic(h.db, rosa, 'games', 'Sample game', 'Sample: name a book with a color', NOW);
    const { postId } = await reply(h.db, sam, games.topicId, 'Sample: The Color Purple', NOW);
    await expect(tools.moderateFromPost(h.db, sam, 'post', postId, true, 'Sample: off topic')).rejects.toThrow('staff_only');
    await tools.setRole(h.db, staff, sam, 'game_moderator', true, 'Sample: runs the games', NOW);
    expect(await tools.canModerateTopic(h.db, sam, games.topicId)).toBe(true);
    expect(await tools.canModerateTopic(h.db, sam, hello.topicId)).toBe(false);
    await tools.moderateFromPost(h.db, sam, 'post', postId, true, 'Sample: spoiler');
    expect((await topic(h.db, games.topicId)).posts).toHaveLength(1);
    await expect(tools.moderateFromPost(h.db, sam, 'post', hello.postId, true, 'Sample: no')).rejects.toThrow('staff_only');
    await tools.moderateFromPost(h.db, staff, 'topic', hello.topicId, true, 'Sample: duplicate topic');
    await expect(topic(h.db, hello.topicId)).rejects.toThrow('not_found');
  });

  it('labels Tour Guides and Game Moderators beside their names', async () => {
    await tools.setRole(h.db, staff, rosa, 'tour_guide', true, 'Sample reason', NOW);
    await tools.setRole(h.db, staff, rosa, 'book_data', true, 'Sample reason', NOW);
    expect(await tools.labelsFor(h.db, [rosa, sam])).toEqual({ [rosa]: ['Tour Guide'] });
  });
});

describe('book data', () => {
  it('Book Data volunteers fix a title and write a description that outside lookups keep', async () => {
    const b = await h.work('Sample Mocking Bird');
    await expect(tools.editWork(h.db, rosa, b.workId, { title: 'Sample Mockingbird' }, 'Sample: typo')).rejects.toThrow('staff_only');
    await tools.setRole(h.db, staff, rosa, 'book_data', true, 'Sample reason', NOW);
    expect(await tools.editWork(h.db, rosa, b.workId, { title: 'Sample Mockingbird', seriesNo: 2, series: 'Sample Series' }, 'Sample: typo')).toEqual({ changed: ['title', 'series', 'series_no'] });
    const [found] = await tools.findBooks(h.db, 'mockingbird');
    expect(found).toMatchObject({ title: 'Sample Mockingbird', series: 'Sample Series', seriesNo: 2 });
    expect((await tools.findBooks(h.db, b.isbn))[0].id).toBe(b.workId);
    await tools.editEdition(h.db, rosa, b.isbn, { format: 'hardcover', description: 'Sample: a story about a town.' }, 'Sample: better blurb');
    const fake = async () => ({ ok: true, json: async () => ({ [`ISBN:${b.isbn}`]: { title: 'X', description: 'Outside text' } }) });
    const meta = await lookupBook(h.db, b.isbn, { fetch: fake, now: new Date('2027-12-01') });
    expect(meta.description).toBe('Sample: a story about a town.');
    expect((await tools.findBooks(h.db, b.isbn))[0].editions[0]).toMatchObject({ format: 'hardcover', staffDescription: true });
  });

  it('merges two records of one book: editions move, wishes keep the earliest place, duplicates drop', async () => {
    const keep = await h.work('Sample Hobbit');
    const dupe = await h.work('Sample The Hobbit');
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, '2025-05-01'), ($1, $3, '2024-01-01'), ($4, $3, '2026-01-01')`, [rosa, keep.workId, dupe.workId, sam]);
    await h.db.query(`INSERT INTO reviews (work_id, member_id, rating) VALUES ($1, $3, 5), ($2, $3, 4), ($2, $4, 3)`, [keep.workId, dupe.workId, rosa, sam]);
    await expect(tools.mergeWorks(h.db, staff, keep.workId, keep.workId, 'Sample')).rejects.toThrow('bad_request');
    const out = await tools.mergeWorks(h.db, staff, keep.workId, dupe.workId, 'Sample: same book');
    expect(out.dropped).toMatchObject({ wishes: 1, reviews: 1 });
    expect((await h.db.query(`SELECT count(*)::int AS n FROM works WHERE id = $1`, [dupe.workId]))[0].n).toBe(0);
    expect(Number((await h.db.query(`SELECT work_id FROM editions WHERE isbn = $1`, [dupe.isbn]))[0].work_id)).toEqual(keep.workId);
    const wishes = await h.db.query(`SELECT member_id, added_at FROM wishes WHERE work_id = $1 ORDER BY member_id`, [keep.workId]);
    expect(wishes.map((w) => new Date(w.added_at).toISOString().slice(0, 10))).toEqual(['2024-01-01', '2026-01-01']);
    expect((await h.db.query(`SELECT count(*)::int AS n FROM reviews WHERE work_id = $1`, [keep.workId]))[0].n).toBe(2);
    expect((await lastLog()).target).toContain(`book ${dupe.workId} into ${keep.workId}`);
  });
});

describe('Market shipping', () => {
  it('ships with a tracking number the member sees and gets by email', async () => {
    const { itemId } = await addMarketItem(h.db, staff, { title: 'Sample Book Lot', author: 'Sample Author', kind: 'overstock', priceCents: 1200, stock: 3, blurb: 'Sample lot' }, 'Sample: new mug');
    const { orderId } = await buyMarketItem(h.db, rosa, itemId, 1, NOW);
    await expect(settleMarketOrder(h.db, staff, orderId, 'shipped', 'Sample', NOW, { carrier: 'Pony' })).rejects.toThrow('bad_request');
    await settleMarketOrder(h.db, staff, orderId, 'shipped', 'Sample: mailed today', NOW, { carrier: 'USPS', tracking: '9400 1000 0000' });
    expect((await myMarketOrders(h.db, rosa))[0]).toMatchObject({ status: 'shipped', carrier: 'USPS', tracking: '9400 1000 0000' });
    expect(await h.lastMail(rosa, 'market_shipped')).toMatchObject({ tracking: '9400 1000 0000', carrier: 'USPS' });
  });
});

describe('Box-O-Books desk', () => {
  it('finds waiting boxes, suggests a match, and nudges a quiet trade once a week', async () => {
    const list = async (m, title, at) => Number((await h.db.query(`INSERT INTO box_listings (member_id, title, description, book_count, created_at) VALUES ($1, $2, 'Sample box', 10, $3) RETURNING id`, [m, title, at]))[0].id);
    const a = await list(rosa, 'Sample cozy mysteries', '2026-11-01');
    const b = await list(sam, 'Sample westerns', '2026-11-20');
    const desk = await tools.boxDesk(h.db, NOW);
    expect(desk.waiting.map((x) => x.id)).toEqual([a, b]);
    expect(desk.matches).toHaveLength(1);
    await tools.suggestBoxMatch(h.db, staff, a, b);
    expect(await h.lastMail(sam, 'box_match')).toMatchObject({ mine: 'Sample westerns', other: 'Sample cozy mysteries' });
    const [t] = await h.db.query(`INSERT INTO box_trades (listing_id, owner_id, offerer_id, offer, created_at) VALUES ($1, $2, $3, 'Sample: my westerns', '2026-12-01') RETURNING id`, [a, rosa, sam]);
    expect((await tools.boxDesk(h.db, NOW)).quiet.map((x) => x.id)).toEqual([Number(t.id)]);
    expect(await tools.nudgeTrade(h.db, staff, Number(t.id), 'Sample: any news?', NOW)).toEqual({ sent: 1 });
    await expect(tools.nudgeTrade(h.db, staff, Number(t.id), '', NOW)).rejects.toThrow('too_soon');
  });
});

describe('reports', () => {
  it('adds up revenue, money held and request outcomes', async () => {
    await h.db.query(`INSERT INTO payments (member_id, item, price_cents, fee_cents, total_cents, method, status, paid_at) VALUES ($1, 'standard', 2500, 0, 2500, 'test_card', 'paid', $2), ($1, 'money', 1000, 99, 1099, 'pbs_money', 'paid', $2)`, [rosa, NOW]);
    const r = await tools.reports(h.db, NOW);
    expect(r.revenue30.totalCents).toBe(2500);
    expect(r.held.moneyCents).toBe(5000);
    expect(r.outcomes90).toEqual({ total: 0, lines: [] });
    expect(r.club30).toMatchObject({ openProblems: 0 });
  });
});
