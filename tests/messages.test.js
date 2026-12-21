// Personal messages, Requestor Conditions, the Wrapper, and forum edits and search. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as msg from '../src/server/messages.js';
import { renderRow } from '../src/server/email.js';
import { requestCopy, moveRequestTo, glance } from '../src/server/club.js';
import { myRequests } from '../src/server/member.js';
import { newTopic, topic } from '../src/server/community.js';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
const addr = (id) => h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'GA', '30000')`, [id]);

async function swap() {
  const s = await h.member('s');
  const a = await h.member('a', { credits: 1 });
  await addr(s); await addr(a);
  const { isbn } = await h.work('Sample Swapped Book');
  const copy = await h.post(s, isbn);
  const { requestId } = await requestCopy(h.db, a, copy, T0);
  return { s, a, requestId };
}

describe('Personal messages', () => {
  it('sends by nickname or about a swap, counts unread, replies, deletes and reports', async () => {
    const { s, a, requestId } = await swap();
    const x = await h.member('x');
    await h.db.query(`UPDATE members SET nickname = 'SampleS' WHERE id = $1`, [s]);
    await expect(msg.sendMessage(h.db, a, { to: 'nobody', subject: 'Hi', body: 'Hello' }, T0)).rejects.toEqual(err('no_such_member'));
    await msg.sendMessage(h.db, a, { to: 'samples', subject: 'Hi', body: 'Sample hello' }, T0);
    const { messageId } = await msg.sendMessage(h.db, a, { requestId, subject: 'About the book', body: 'Sample: thanks!' }, T0);
    await expect(msg.sendMessage(h.db, x, { requestId, subject: 'x', body: 'x' }, T0)).rejects.toEqual(err('not_yours'));
    expect((await glance(h.db, s)).unread).toBe(2);
    const box = await msg.mailbox(h.db, s);
    // The email names the book and subject, and says a thank-you note is a separate email.
    const row = (await h.db.query(`SELECT * FROM email_outbox WHERE template = 'new_message' ORDER BY id DESC LIMIT 1`))[0];
    const mail = await renderRow(h.db, row, {});
    expect(JSON.stringify(mail)).toMatch(/about Sample Swapped Book/);
    expect(JSON.stringify(mail)).toMatch(/Subject: “About the book”/);
    expect(box.inbox[0]).toMatchObject({ subject: 'About the book', book: 'Sample Swapped Book', from: 'Sample' });
    await msg.markRead(h.db, s, messageId, T0);
    expect((await glance(h.db, s)).unread).toBe(1);
    await msg.sendMessage(h.db, s, { replyTo: messageId, subject: 'Re: About the book', body: 'Sample: you’re welcome' }, T0);
    expect((await msg.mailbox(h.db, a)).inbox[0].subject).toBe('Re: About the book');
    await msg.reportMessage(h.db, s, messageId, T0);
    expect((await h.db.query(`SELECT subject FROM support_tickets`))[0].subject).toContain('Reported message');
    await msg.deleteMessage(h.db, s, messageId);
    expect((await msg.mailbox(h.db, s)).inbox).toHaveLength(1);
    expect((await msg.mailbox(h.db, a)).sent).toHaveLength(2); // still in the sender's Sent
  });
});

describe('Requestor Conditions notes (Liese, Dec 17)', () => {
  it('accepts plain conditions and refuses contact details or requests to talk', () => {
    expect(msg.conditionNoteProblem('Hardcovers only')).toBeNull();
    expect(msg.conditionNoteProblem('Sample: allergic to cats')).toBeNull();
    expect(msg.conditionNoteProblem('email me at a@b.com')).toBe('note_no_contact');
    expect(msg.conditionNoteProblem('call 555-123-4567')).toBe('note_no_contact');
    expect(msg.conditionNoteProblem('see www.example.org')).toBe('note_no_contact');
    expect(msg.conditionNoteProblem('Please contact me first')).toBe('note_no_discussion');
    expect(msg.conditionNoteProblem('Please PM first')).toBe('note_no_discussion');
    expect(msg.conditionNoteProblem('2125551234')).toBe('note_no_contact');
    expect(msg.conditionNoteProblem('12125551234')).toBe('note_no_contact');
    expect(msg.conditionNoteProblem('Read the text first')).toBeNull();
    for (const ok of ['ISBN 9780140449136 only', 'Only books printed 1990-2005', 'No books older than 1980. 2000 or later is best.']) expect(msg.conditionNoteProblem(ok)).toBeNull();
    expect(msg.conditionNoteProblem('let me know before mailing')).toBe('note_no_discussion');
  });
});

describe('Requestor Conditions saving', () => {
  it('refuses a note with contact details and keeps the old one', async () => {
    const a = await h.member('a');
    await msg.setConditions(h.db, a, { note: 'Hardcovers only' });
    await expect(msg.setConditions(h.db, a, { note: 'call 555-123-4567' })).rejects.toMatchObject({ code: 'note_no_contact' });
    expect((await msg.conditions(h.db, a)).note).toBe('Hardcovers only');
  });
});

describe('Requestor Conditions and the Wrapper', () => {
  it('shows the requester’s wishes to the sender, and prints the Wrapper only for the sender after yes', async () => {
    const { s, a, requestId } = await swap();
    await msg.setConditions(h.db, a, { wantSmokeFree: true, wantPetFree: true, note: 'Sample: allergic to cats' });
    await msg.setConditions(h.db, s, { homeSmokeFree: true, homePetFree: false });
    const req = (await myRequests(h.db, s)).toSend[0];
    expect(req.wants).toMatchObject({ wants: ['smoke-free homes', 'pet-free homes'], note: 'Sample: allergic to cats' });
    expect((await myRequests(h.db, a)).toMe[0].senderHome).toEqual(['smoke-free home', 'pets in the home']);
    await expect(msg.wrapper(h.db, s, requestId)).rejects.toEqual(err('bad_status'));
    await moveRequestTo(h.db, s, requestId, 'accepted', T0);
    await expect(msg.wrapper(h.db, a, requestId)).rejects.toEqual(err('not_found'));
    const w = await msg.wrapper(h.db, s, requestId);
    expect(w).toMatchObject({ title: 'Sample Swapped Book', to: { line1: '1 Sample Lane', zip: '30000' }, from: { city: 'Sampleton' } });
  });
});

describe('Forum edits and search', () => {
  it('lets members edit and remove their own posts, and finds topics by words', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    const { topicId } = await newTopic(h.db, a, 'reading', 'Sample cozy mysteries', 'Sample: anyone love a good cozy?', T0);
    let t = await topic(h.db, topicId, a);
    const postId = t.posts[0].id;
    expect(t.posts[0].mine).toBe(true);
    await expect(msg.editPost(h.db, b, postId, 'not mine', T0)).rejects.toEqual(err('not_found'));
    await msg.editPost(h.db, a, postId, 'Sample: anyone love a good cozy mystery?', T0);
    t = await topic(h.db, topicId, b);
    expect(t.posts[0]).toMatchObject({ mine: false });
    expect(t.posts[0].edited).toBeTruthy();
    expect((await msg.searchForums(h.db, 'cozy mystery'))[0].topicId).toBe(topicId);
    expect(await msg.searchForums(h.db, 'thriller')).toEqual([]);
    await msg.removeOwnPost(h.db, a, postId);
    expect(await msg.searchForums(h.db, 'cozy')).toEqual([]);
  });

  it('keeps the Current Affairs and Politics forum for signed-in members only', async () => {
    const a = await h.member('pol');
    const { forums, topics } = await import('../src/server/community.js');
    const list = await forums(h.db);
    expect(list.find((f) => f.slug === 'bazaar')).toMatchObject({ membersOnly: false });
    expect(list.find((f) => f.slug === 'politics')).toMatchObject({ membersOnly: true });
    const { topicId } = await newTopic(h.db, a, 'politics', 'Sample election chat', 'Sample: who is reading about the election?', T0);
    await expect(topics(h.db, 'politics', 50, false)).rejects.toEqual(err('members_only'));
    await expect(topic(h.db, topicId, null)).rejects.toEqual(err('members_only'));
    expect((await topics(h.db, 'politics', 50, true)).topics.length).toBe(1);
    expect((await topic(h.db, topicId, a)).posts.length).toBe(1);
    expect(await msg.searchForums(h.db, 'election', false)).toEqual([]);
    expect((await msg.searchForums(h.db, 'election', true))[0].topicId).toBe(topicId);
    // Nothing from it leaks to guests through Home, Hot Topic or its photos.
    const { homeSections } = await import('../src/server/home.js');
    const { spotlights } = await import('../src/server/rewards.js');
    const { photoFile } = await import('../src/server/community-fun.js');
    expect(JSON.stringify(await homeSections(h.db, T0))).not.toContain('election');
    expect(JSON.stringify(await spotlights(h.db, T0))).not.toContain('election');
    const [{ id: postId }] = await h.db.query(`SELECT id FROM forum_posts WHERE topic_id = $1`, [topicId]);
    const [{ id: photoId }] = await h.db.query(`INSERT INTO photos (member_id, purpose, post_id, mime, bytes, status) VALUES ($1, 'post', $2, 'image/png', '\\x89504e47', 'approved') RETURNING id`, [a, postId]);
    await expect(photoFile(h.db, Number(photoId), null)).rejects.toEqual(err('not_found'));
    expect((await photoFile(h.db, Number(photoId), { id: a })).public).toBe(false);
  });
});

describe('Empty forums with hyphenated names', () => {
  it('opens the empty Club forums over the web and lets a member start the first post', async () => {
    const { handle } = await import('../src/server/api.js');
    const a = await h.member('a');
    const url = 'https://x.test/api/forums/club-scifi';
    const ctx = { db: h.db, mailer: { send: async () => {} }, env: {}, now: T0 };
    const res = await handle(new Request(url), ctx);
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).toContain("\"topics\":[]");
    expect((await handle(new Request('https://x.test/api/forums/bazaar'), ctx)).status).toBe(200);
    expect((await newTopic(h.db, a, 'club-scifi', 'Sample first post', 'Sample hello', T0)).topicId).toBeGreaterThan(0);
  });
});
