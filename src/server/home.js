// The live Home page's club sections: what members are talking about, books just posted, and the club
// in numbers, all from the database (the preview keeps its Sample versions).
import { num } from './db.js';

const SENDER_OK = `EXISTS (SELECT 1 FROM members s WHERE s.id = pc.member_id AND s.status = 'active' AND NOT s.vacation_hold AND NOT s.shelf_hold)
  AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))`;

export async function homeSections(db, now = new Date()) {
  const talk = await db.query(`
    SELECT t.id, t.title, f.name AS forum, coalesce(m.nickname, m.first_name) AS by, p.body,
           (SELECT count(*)::int - 1 FROM forum_posts x WHERE x.topic_id = t.id AND NOT x.hidden) AS replies
    FROM forum_topics t JOIN forums f ON f.id = t.forum_id AND NOT f.members_only
    JOIN LATERAL (SELECT body, member_id FROM forum_posts p WHERE p.topic_id = t.id AND NOT p.hidden ORDER BY p.created_at DESC, p.id DESC LIMIT 1) p ON true
    JOIN members m ON m.id = p.member_id
    WHERE NOT t.hidden ORDER BY t.last_post_at DESC LIMIT 3`);
  const posted = await db.query(`
    SELECT DISTINCT ON (w.id) w.id, w.title, w.author, e.isbn, pc.posted_at
    FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
    WHERE pc.removed_at IS NULL AND pc.posted_at > $1 AND ${SENDER_OK}
    ORDER BY w.id, pc.posted_at DESC`, [new Date(now.getTime() - 14 * 864e5)]);
  posted.sort((a, b) => new Date(b.posted_at) - new Date(a.posted_at));
  const [n] = await db.query(`
    SELECT (SELECT count(*)::int FROM members WHERE status = 'active') AS members,
           (SELECT count(*)::int FROM posted_copies pc WHERE pc.removed_at IS NULL) AS on_shelves,
           (SELECT count(*)::int FROM requests WHERE status IN ('received', 'received_with_problem')) AS swapped,
           (SELECT round(avg(extract(epoch FROM closed_at - mailed_at)) / 86400, 1) FROM requests
              WHERE status = 'received' AND mailed_at IS NOT NULL AND closed_at > $1) AS trip_days`, [new Date(now.getTime() - 90 * 864e5)]);
  const excerpt = (s) => {
    // The member's own words: leave out quoted lines ("> …") and the "Name wrote:" line before them.
    const lines = String(s || '').split('\n');
    const t = lines.filter((l, i) => !/^>/.test(l) && !(/wrote:\s*$/.test(l) && /^>/.test(lines[i + 1] || ''))).join(' ').replace(/\s+/g, ' ').trim();
    return t.length > 140 ? t.slice(0, 137).replace(/\s+\S*$/, '') + '…' : t; };
  return {
    talk: talk.map((t) => ({ topicId: num(t.id), title: t.title, forum: t.forum, by: t.by, excerpt: excerpt(t.body), replies: Math.max(0, t.replies) })),
    justPosted: posted.slice(0, 6).map((b) => ({ workId: num(b.id), title: b.title, author: b.author, isbn: b.isbn })),
    numbers: { members: n.members, onShelves: n.on_shelves, swapped: n.swapped, tripDays: n.trip_days == null ? null : Number(n.trip_days) },
  };
}
