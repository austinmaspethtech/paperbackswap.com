// Launch list C26: friends, the public member page (opt-in), and watching a forum topic.
import { ClubError, num, one } from './db.js';
import { sendEmail } from './email.js';
import { myStamps } from './rewards.js';
import { apples } from './kids.js';

const FREE = `pc.removed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))`;
const year = (d) => (d ? new Date(d).getUTCFullYear() : null);

async function byNickname(db, nickname) {
  const n = String(nickname || '').trim().slice(0, 30);
  if (n.length < 2) throw new ClubError('not_found', 404);
  return one(await db.query(`SELECT id, nickname, joined_on, profile_public, status, vacation_hold, shelf_hold FROM members WHERE lower(nickname) = lower($1)`, [n]));
}

// ---------- Friends ----------

export async function addFriend(db, memberId, nickname) {
  const f = await byNickname(db, nickname);
  if (!f || f.status !== 'active') throw new ClubError('no_such_member', 404);
  if (num(f.id) === memberId) throw new ClubError('bad_request');
  const n = one(await db.query(`SELECT count(*)::int AS n FROM friends WHERE member_id = $1`, [memberId])).n;
  if (n >= 500) throw new ClubError('too_many_friends');
  await db.query(`INSERT INTO friends (member_id, friend_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [memberId, f.id]);
  return { friend: f.nickname };
}

export async function removeFriend(db, memberId, nickname) {
  const f = await byNickname(db, nickname);
  if (f) await db.query(`DELETE FROM friends WHERE member_id = $1 AND friend_id = $2`, [memberId, f.id]);
  return { removed: true };
}

/**
 * My Friends: each friend's nickname, how many books are on their shelf, and what they posted in
 * the last 30 days. A friend's shelf shows only if their member page is public.
 */
export async function myFriends(db, memberId, now = new Date()) {
  const rows = await db.query(
    `SELECT m.id, m.nickname, m.joined_on, m.profile_public,
            (SELECT count(*)::int FROM posted_copies pc WHERE pc.member_id = m.id AND ${FREE}) AS on_shelf
     FROM friends f JOIN members m ON m.id = f.friend_id
     WHERE f.member_id = $1 AND m.status = 'active' AND m.nickname IS NOT NULL ORDER BY lower(m.nickname)`, [memberId]);
  const since = new Date(now.getTime() - 30 * 864e5);
  const pub = rows.filter((r) => r.profile_public).map((r) => r.id);
  const recent = pub.length ? await db.query(
    `SELECT x.member_id, x.title, x.isbn FROM (
       SELECT pc.member_id, w.title, pc.isbn, row_number() OVER (PARTITION BY pc.member_id ORDER BY pc.posted_at DESC) AS k
       FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
       WHERE pc.member_id = ANY($1::bigint[]) AND pc.posted_at >= $2 AND ${FREE}) x WHERE x.k <= 3`, [`{${pub.join(',')}}`, since]) : [];
  return rows.map((r) => ({
    nickname: r.nickname, since: year(r.joined_on), public: r.profile_public,
    onShelf: r.profile_public ? r.on_shelf : null,
    justPosted: recent.filter((b) => String(b.member_id) === String(r.id)).map((b) => ({ title: b.title, isbn: b.isbn })),
  }));
}

// ---------- Member page ----------

/** A member's page as others see it: only when they've chosen to show it (or it's your own). */
export async function memberPage(db, nickname, viewerId = null, now = new Date()) {
  const m = await byNickname(db, nickname);
  if (!m || m.status !== 'active') throw new ClubError('not_found', 404);
  const own = viewerId != null && num(m.id) === viewerId;
  if (!m.profile_public && !own) return { nickname: m.nickname, private: true, isFriend: await isFriend(db, viewerId, m.id) };
  const [shelf, counts, st] = await Promise.all([
    db.query(
      `SELECT w.title, w.author, w.genre, pc.isbn, e.format FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
       WHERE pc.member_id = $1 AND ${FREE} ORDER BY lower(w.title) LIMIT 300`, [m.id]),
    db.query(
      `SELECT count(*) FILTER (WHERE sender_id = $1 AND status IN ('received', 'received_with_problem'))::int AS mailed,
              count(*) FILTER (WHERE requester_id = $1 AND status IN ('received', 'received_with_problem'))::int AS received
       FROM requests WHERE sender_id = $1 OR requester_id = $1`, [m.id]).then(one),
    myStamps(db, num(m.id), now).catch(() => null),
  ]);
  return {
    nickname: m.nickname, private: false, own, since: year(m.joined_on), mailed: counts.mailed, received: counts.received,
    away: m.vacation_hold || m.shelf_hold,
    stamps: st ? st.stamps.map((s) => ({ name: s.name, says: s.says })) : [], standing: st?.standing?.name || null, passportPages: st?.passport?.pages || 0,
    shelf: shelf.map((b) => ({ title: b.title, author: b.author, genre: b.genre || '', isbn: b.isbn, format: b.format })),
    apples: await apples(db, num(m.id)),
    isFriend: await isFriend(db, viewerId, m.id),
  };
}

async function isFriend(db, viewerId, memberId) {
  if (viewerId == null) return false;
  return !!one(await db.query(`SELECT 1 FROM friends WHERE member_id = $1 AND friend_id = $2`, [viewerId, memberId]));
}

export async function setProfilePublic(db, memberId, on) {
  const m = one(await db.query(`UPDATE members SET profile_public = $2 WHERE id = $1 RETURNING nickname`, [memberId, !!on]));
  if (on && !m?.nickname) {
    await db.query(`UPDATE members SET profile_public = false WHERE id = $1`, [memberId]);
    throw new ClubError('need_nickname');
  }
  return { profilePublic: !!on };
}

// ---------- Watching a topic ----------

export async function watchTopic(db, memberId, topicId, on = true, now = new Date()) {
  if (on) {
    const t = one(await db.query(`SELECT 1 FROM forum_topics WHERE id = $1 AND NOT hidden`, [topicId]));
    if (!t) throw new ClubError('not_found', 404);
    const n = one(await db.query(`SELECT count(*)::int AS n FROM topic_watches WHERE member_id = $1`, [memberId])).n;
    if (n >= 200) throw new ClubError('too_many_watches');
    await db.query(`INSERT INTO topic_watches (member_id, topic_id, seen_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [memberId, topicId, now]);
  } else await db.query(`DELETE FROM topic_watches WHERE member_id = $1 AND topic_id = $2`, [memberId, topicId]);
  return { watching: !!on };
}

/** Called when a member opens a topic: are they watching it, and they've now seen it. */
export async function sawTopic(db, memberId, topicId, now = new Date()) {
  const r = await db.query(`UPDATE topic_watches SET seen_at = $3 WHERE member_id = $1 AND topic_id = $2 RETURNING 1`, [memberId, topicId, now]);
  return r.length > 0;
}

/** Topics I watch, newest activity first, with whether there's something new since I looked. */
export async function watchedTopics(db, memberId) {
  const rows = await db.query(
    `SELECT t.id, t.title, t.last_post_at, f.name AS forum, w.seen_at FROM topic_watches w
     JOIN forum_topics t ON t.id = w.topic_id JOIN forums f ON f.id = t.forum_id
     WHERE w.member_id = $1 AND NOT t.hidden ORDER BY t.last_post_at DESC LIMIT 200`, [memberId]);
  return rows.map((r) => ({ topicId: num(r.id), title: r.title, forum: r.forum, lastPost: new Date(r.last_post_at).toISOString(), unread: new Date(r.last_post_at) > new Date(r.seen_at) }));
}

/** A new reply: one email to each watcher (not the poster) until they look at the topic again. */
export async function notifyWatchers(db, topicId, posterId, now = new Date()) {
  const rows = await db.query(
    `UPDATE topic_watches w SET notified_at = $3
     WHERE w.topic_id = $1 AND w.member_id <> $2 AND (w.notified_at IS NULL OR w.notified_at <= w.seen_at)
       AND EXISTS (SELECT 1 FROM members m WHERE m.id = w.member_id AND m.status = 'active')
     RETURNING w.member_id`, [topicId, posterId, now]);
  if (!rows.length) return 0;
  const t = one(await db.query(
    `SELECT t.title, coalesce(m.nickname, m.first_name) AS by FROM forum_topics t, members m WHERE t.id = $1 AND m.id = $2`, [topicId, posterId]));
  for (const r of rows) await sendEmail(db, { memberId: num(r.member_id), template: 'topic_reply', data: { topicId, title: t.title, by: t.by } });
  return rows.length;
}
