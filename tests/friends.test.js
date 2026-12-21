import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { addFriend, removeFriend, myFriends, memberPage, watchTopic, sawTopic, watchedTopics, notifyWatchers } from '../src/server/friends.js';
import { setPrefs } from '../src/server/account.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-10T12:00:00Z');
const nick = (id, n) => h.db.query(`UPDATE members SET nickname = $2 WHERE id = $1`, [id, n]);

describe('community (C26)', () => {
  it('keeps a Friends list with what friends just posted', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    await nick(a, 'SampleAnn'); await nick(b, 'SampleBo');
    await expect(addFriend(h.db, a, 'SampleAnn')).rejects.toThrow();
    await expect(addFriend(h.db, a, 'Nobody')).rejects.toThrow('no_such_member');
    await addFriend(h.db, a, 'samplebo');
    const w = await h.work('Sample Friendly Book');
    await h.post(b, w.isbn, new Date(T0.getTime() - 864e5));
    let list = await myFriends(h.db, a, T0);
    expect(list).toEqual([{ nickname: 'SampleBo', since: expect.any(Number), public: false, onShelf: null, justPosted: [] }]);
    await setPrefs(h.db, b, { profilePublic: true });
    list = await myFriends(h.db, a, T0);
    expect(list[0]).toMatchObject({ onShelf: 1, justPosted: [{ title: 'Sample Friendly Book' }] });
    await removeFriend(h.db, a, 'SampleBo');
    expect(await myFriends(h.db, a, T0)).toEqual([]);
  });

  it('shows a member page only when the member chooses it', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    await nick(b, 'SampleBo');
    const w = await h.work('Sample Shelf Book');
    await h.post(b, w.isbn);
    expect(await memberPage(h.db, 'SampleBo', a, T0)).toMatchObject({ private: true });
    expect(await memberPage(h.db, 'SampleBo', b, T0)).toMatchObject({ private: false, own: true });
    await expect(setPrefs(h.db, a, { profilePublic: true })).rejects.toThrow('need_nickname');
    await setPrefs(h.db, b, { profilePublic: true });
    const p = await memberPage(h.db, 'SampleBo', null, T0);
    expect(p).toMatchObject({ nickname: 'SampleBo', private: false, mailed: 0, shelf: [{ title: 'Sample Shelf Book', genre: expect.any(String) }] });
    expect(JSON.stringify(p)).not.toContain('sample-b@example.test');
    expect(JSON.stringify(p)).not.toMatch(/"b"/); // no last name
  });

  it('emails a watcher once per new reply until they look again', async () => {
    const a = await h.member('a'); const b = await h.member('b');
    const [t] = await h.db.query(`INSERT INTO forum_topics (forum_id, member_id, title) SELECT id, $1, 'Sample topic' FROM forums WHERE slug = 'reading' RETURNING id`, [a]);
    const topicId = Number(t.id);
    await watchTopic(h.db, a, topicId, true, T0);
    expect(await notifyWatchers(h.db, topicId, a, T0)).toBe(0); // your own reply
    expect(await notifyWatchers(h.db, topicId, b, new Date(T0.getTime() + 1000))).toBe(1);
    expect(await notifyWatchers(h.db, topicId, b, new Date(T0.getTime() + 2000))).toBe(0);
    expect(await h.lastMail(a, 'topic_reply')).toMatchObject({ topicId, title: 'Sample topic' });
    await h.db.query(`UPDATE forum_topics SET last_post_at = $2 WHERE id = $1`, [topicId, new Date(T0.getTime() + 2000)]);
    expect((await watchedTopics(h.db, a))[0].unread).toBe(true);
    expect(await sawTopic(h.db, a, topicId, new Date(T0.getTime() + 3000))).toBe(true);
    expect((await watchedTopics(h.db, a))[0].unread).toBe(false);
    expect(await notifyWatchers(h.db, topicId, b, new Date(T0.getTime() + 4000))).toBe(1);
    await watchTopic(h.db, a, topicId, false);
    expect(await watchedTopics(h.db, a)).toEqual([]);
  });
});
