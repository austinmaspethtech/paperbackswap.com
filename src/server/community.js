// Forums and "Ask the team". A la Carte members can read but not post (club rule).
import { ClubError, one, num } from './db.js';
import { MEMBERSHIPS } from '../lib/rules.js';
import { membershipOf } from './club.js';

const who = `coalesce(m.nickname, m.first_name)`;
const iso = (d) => (d ? new Date(d).toISOString() : null);

export async function forums(db) {
  const rows = await db.query(
    `SELECT f.slug, f.name, f.blurb, f.members_only,
            (SELECT count(*)::int FROM forum_topics t WHERE t.forum_id = f.id AND NOT t.hidden AND EXISTS (SELECT 1 FROM forum_posts p WHERE p.topic_id = t.id AND NOT p.hidden)) AS topics,
            (SELECT max(t.last_post_at) FROM forum_topics t WHERE t.forum_id = f.id AND NOT t.hidden) AS last_post
     FROM forums f ORDER BY f.sort`);
  return rows.map((r) => ({ slug: r.slug, name: r.name, blurb: r.blurb, membersOnly: r.members_only, topics: r.topics, lastPost: r.last_post ? iso(r.last_post) : null }));
}

export async function topics(db, slug, limit = 50, signedIn = false) {
  const f = one(await db.query(`SELECT id, name, members_only FROM forums WHERE slug = $1`, [slug]));
  if (!f) throw new ClubError('not_found', 404);
  if (f.members_only && !signedIn) throw new ClubError('members_only', 403); // guests, and search engines, never see these
  const rows = await db.query(
    `SELECT t.id, t.title, t.created_at, t.last_post_at, t.locked, ${who} AS by,
            (SELECT count(*)::int - 1 FROM forum_posts p WHERE p.topic_id = t.id AND NOT p.hidden) AS replies
     FROM forum_topics t JOIN members m ON m.id = t.member_id
     WHERE t.forum_id = $1 AND NOT t.hidden AND EXISTS (SELECT 1 FROM forum_posts p WHERE p.topic_id = t.id AND NOT p.hidden) ORDER BY t.last_post_at DESC LIMIT $2`, [f.id, limit]);
  return { forum: { slug, name: f.name }, topics: rows.map((r) => ({ id: num(r.id), title: r.title, by: r.by, replies: Math.max(0, r.replies), lastPost: iso(r.last_post_at), locked: r.locked })) };
}

export async function topic(db, topicId, viewerId = null) {
  const t = one(await db.query(`SELECT t.id, t.title, t.locked, f.slug, f.name, f.members_only FROM forum_topics t JOIN forums f ON f.id = t.forum_id WHERE t.id = $1 AND NOT t.hidden`, [topicId]));
  if (!t) throw new ClubError('not_found', 404);
  if (t.members_only && viewerId == null) throw new ClubError('members_only', 403);
  const posts = await db.query(
    `SELECT p.id, p.body, p.created_at, p.edited_at, p.member_id, m.forum_signature, ${who} AS by,
            (SELECT count(*)::int FROM post_thanks x WHERE x.post_id = p.id) AS thanks,
            EXISTS (SELECT 1 FROM post_thanks x WHERE x.post_id = p.id AND x.member_id = $2) AS thanked
     FROM forum_posts p JOIN members m ON m.id = p.member_id
     WHERE p.topic_id = $1 AND NOT p.hidden ORDER BY p.created_at, p.id`, [topicId, viewerId ?? 0]);
  return { id: num(t.id), title: t.title, locked: t.locked, forum: { slug: t.slug, name: t.name },
    posts: posts.map((p) => ({ id: num(p.id), body: p.body, by: p.by, at: iso(p.created_at), edited: iso(p.edited_at), signature: p.forum_signature, memberId: num(p.member_id), thanks: p.thanks, thanked: !!p.thanked, mine: viewerId != null && num(p.member_id) === viewerId })) };
}

async function canPost(db, memberId, now) {
  const level = await membershipOf(db, memberId, now);
  if (!MEMBERSHIPS[level].canPostInForums) throw new ClubError('read_only_forums', 403);
}
const clean = (s, max) => String(s || '').replace(/\r/g, '').trim().slice(0, max);

export async function newTopic(db, memberId, slug, title, body, now = new Date()) {
  await canPost(db, memberId, now);
  const t = clean(title, 120), b = clean(body, 5000);
  if (t.length < 3 || !b) throw new ClubError('too_short');
  const f = one(await db.query(`SELECT id FROM forums WHERE slug = $1`, [slug]));
  if (!f) throw new ClubError('not_found', 404);
  return db.tx(async (q) => {
    const row = one(await q.query(`INSERT INTO forum_topics (forum_id, member_id, title, created_at, last_post_at) VALUES ($1, $2, $3, $4, $4) RETURNING id`, [f.id, memberId, t, now]));
    const p = one(await q.query(`INSERT INTO forum_posts (topic_id, member_id, body, created_at) VALUES ($1, $2, $3, $4) RETURNING id`, [row.id, memberId, b, now]));
    return { topicId: num(row.id), postId: num(p.id) };
  });
}

export async function reply(db, memberId, topicId, body, now = new Date()) {
  await canPost(db, memberId, now);
  const b = clean(body, 5000);
  if (!b) throw new ClubError('too_short');
  return db.tx(async (q) => {
    const t = one(await q.query(`SELECT locked FROM forum_topics WHERE id = $1 AND NOT hidden FOR UPDATE`, [topicId]));
    if (!t) throw new ClubError('not_found', 404);
    if (t.locked) throw new ClubError('topic_locked', 409);
    const p = one(await q.query(`INSERT INTO forum_posts (topic_id, member_id, body, created_at) VALUES ($1, $2, $3, $4) RETURNING id`, [topicId, memberId, b, now]));
    await q.query(`UPDATE forum_topics SET last_post_at = $2 WHERE id = $1`, [topicId, now]);
    return { postId: num(p.id) };
  });
}

/** Help page: a question to the team. Guests leave an email; members don't need to. */
export async function askTeam(db, memberId, { subject, body, email }, now = new Date()) {
  const s = clean(subject, 150), b = clean(body, 5000);
  if (s.length < 3 || !b) throw new ClubError('too_short');
  const replyTo = memberId ? null : clean(email, 200).toLowerCase();
  if (!memberId && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo)) throw new ClubError('bad_email');
  if (!memberId) {
    const recent = one(await db.query(`SELECT count(*)::int AS n FROM support_tickets WHERE reply_to = $1 AND created_at > $2`, [replyTo, new Date(now.getTime() - 3600e3)])).n;
    if (recent >= 3) throw new ClubError('too_many_questions', 429);
  }
  const t = one(await db.query(`INSERT INTO support_tickets (member_id, reply_to, subject, body, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [memberId, replyTo, s, b, now]));
  return { ticketId: num(t.id) };
}

/** The member's own questions and problem reports, with any reply from the team. */
export async function myQuestions(db, memberId) {
  const rows = await db.query(
    `SELECT id, kind, subject, body, status, reply, created_at, replied_at FROM support_tickets WHERE member_id = $1 ORDER BY created_at DESC LIMIT 50`, [memberId]);
  return rows.map((r) => ({ id: num(r.id), kind: r.kind, subject: r.subject, body: r.body, status: r.status, reply: r.reply, at: r.created_at ? new Date(r.created_at).toISOString() : null, repliedAt: r.replied_at ? new Date(r.replied_at).toISOString() : null }));
}
