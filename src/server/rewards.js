// Stamps, the Book Passport, standing, the Honor Roll, spotlights, "Helpful" and "Thank you" marks, and Welcome
// Credits. The rules are in src/lib/rewards.js; this file counts what members did.
// Nothing about Stamps is stored: every count is read fresh, so staff hiding a post, a review
// or settling a fake swap removes what it earned. See docs/features/stamps-and-honor-roll.md.
import { ClubError, one, num } from './db.js';
import { toIsbn13 } from './metadata.js';
import { FIFTY, BEYOND } from '../lib/feeling.js';
import {
  ESTABLISHED, MEANINGFUL_REVIEW_CHARS, COUNTED_POST_CHARS, COUNTED_POSTS_PER_DAY, MEMBER_OF_WEEK_CREDITS,
  STAMPS, stampsFor, passportFor, standingFor, PLACES, weekActivity, yearsBetween, SPOTLIGHTS, dailyPick, weekStart, monthStart, dayStart,
  WELCOME, welcomeSteps,
} from '../lib/rewards.js';

const DONE = `('received', 'received_with_problem')`; // fixed list, never member input
// The club map: state codes are a fixed list from the code, never member input.
const SQL_LIST = (xs) => `(${xs.map((x) => `'${x.replace(/[^A-Z]/g, '')}'`).join(', ')})`;
const IN_FIFTY = SQL_LIST(FIFTY);
const IN_BEYOND = SQL_LIST(BEYOND);
const EPOCH = '1970-01-01T00:00:00Z';
const nick = `coalesce(m.nickname, m.first_name)`;

// A mark (Helpful, Thank you) counts only from an established member: in the club 30+ days when
// they gave it, with at least one finished swap. Inlined numbers come from rules, not input.
const established = (g, at) => `(${g}.status = 'active' AND ${g}.joined_on <= (${at})::date - ${Number(ESTABLISHED.daysInClub)}
  AND (SELECT count(*) FROM requests sr WHERE (sr.sender_id = ${g}.id OR sr.requester_id = ${g}.id) AND sr.status IN ${DONE}) >= ${Number(ESTABLISHED.finishedSwaps)})`;

/**
 * Counts for a set of members since a time. `who` is a SQL condition on members m (with $1 = since,
 * further params after). Returns rows keyed by member id.
 */
async function counts(db, who, params, since = EPOCH) {
  const rows = await db.query(
    `SELECT m.id, m.joined_on, ${nick} AS name, m.nickname,
       (SELECT count(*) FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1)::int AS mailed,
       (SELECT count(*) FROM requests r WHERE r.requester_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1)::int AS received,
       (SELECT count(*) FROM wish_offers o JOIN requests r ON r.copy_id = o.copy_id AND r.requester_id = o.member_id
          WHERE o.member_id = m.id AND o.status = 'accepted' AND r.status IN ${DONE} AND r.closed_at >= $1)::int AS wishes_granted,
       (SELECT count(*) FROM reviews v WHERE v.member_id = m.id AND NOT v.hidden AND char_length(coalesce(v.body, '')) >= ${Number(MEANINGFUL_REVIEW_CHARS)}
          AND v.created_at >= $1)::int AS reviews,
       (SELECT count(*) FROM review_helpful h JOIN reviews v ON v.id = h.review_id JOIN members g ON g.id = h.member_id
          WHERE v.member_id = m.id AND NOT v.hidden AND h.member_id <> m.id AND h.created_at >= $1 AND ${established('g', 'h.created_at')})::int AS helpful,
       (SELECT count(*) FROM post_thanks x JOIN forum_posts p ON p.id = x.post_id JOIN forum_topics t ON t.id = p.topic_id JOIN members g ON g.id = x.member_id
          WHERE p.member_id = m.id AND NOT p.hidden AND NOT t.hidden AND x.member_id <> m.id AND x.created_at >= $1 AND ${established('g', 'x.created_at')})::int AS thanks,
       (SELECT coalesce(sum(least(d.n, ${Number(COUNTED_POSTS_PER_DAY)})), 0) FROM (
          SELECT count(*) AS n FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id
          WHERE p.member_id = m.id AND NOT p.hidden AND NOT t.hidden AND char_length(p.body) >= ${Number(COUNTED_POST_CHARS)} AND p.created_at >= $1
          GROUP BY (p.created_at AT TIME ZONE 'UTC')::date) d)::int AS posts,
       EXISTS (SELECT 1 FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id JOIN forums f ON f.id = t.forum_id
          WHERE p.member_id = m.id AND f.slug = 'hello' AND NOT p.hidden AND NOT t.hidden AND p.created_at >= $1) AS said_hello,
       (SELECT count(*) FROM donations d WHERE d.member_id = m.id AND d.created_at >= $1)::int AS gifts,
       (SELECT count(*) FROM spotlights s WHERE s.kind = 'member_week' AND s.member_id = m.id AND s.created_at >= $1)::int AS member_of_week,
       (m.welcomed_back_at IS NOT NULL AND m.welcomed_back_at >= $1) AS welcomed_back,
       (SELECT count(*) FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.top_wished AND r.closed_at >= $1)::int AS top_wished,
       (SELECT count(*) FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.wished_since IS NOT NULL
          AND r.requested_at - r.wished_since >= interval '365 days' AND r.closed_at >= $1)::int AS long_wishes,
       (SELECT count(*) FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.unique_wish AND r.closed_at >= $1)::int AS unique_wishes,
       (SELECT count(*) FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
          WHERE pc.member_id = m.id AND pc.came_from IS NULL AND pc.posted_at >= $1
            AND NOT EXISTS (SELECT 1 FROM posted_copies o JOIN editions oe ON oe.isbn = o.isbn WHERE oe.work_id = e.work_id AND (o.posted_at, o.id) < (pc.posted_at, pc.id))
            AND EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.sender_id = m.id AND r.status IN ${DONE}))::int AS first_posts,
       (SELECT count(*) FROM requests r JOIN members g ON g.id = r.requester_id WHERE r.sender_id = m.id AND r.great_job AND r.status IN ${DONE}
          AND r.closed_at >= $1 AND ${established('g', 'r.closed_at')})::int AS great_job,
       (SELECT count(*) FROM kudos k JOIN members g ON g.id = k.from_id WHERE k.to_id = m.id AND k.created_at >= $1 AND ${established('g', 'k.created_at')})::int AS kudos,
       ((SELECT count(*) FROM hauls hl WHERE hl.member_id = m.id AND hl.created_at >= $1
           AND EXISTS (SELECT 1 FROM photos ph WHERE ph.haul_id = hl.id AND ph.status = 'approved'))
        + (SELECT count(*) FROM member_videos v WHERE v.member_id = m.id AND v.status = 'shown' AND v.created_at >= $1))::int AS hauls,
       (SELECT count(DISTINCT r.ship_state) FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1 AND r.ship_state IN ${IN_FIFTY})::int AS states_sent,
       (SELECT count(DISTINCT pc.home_state) FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
          WHERE r.requester_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1 AND pc.home_state IN ${IN_FIFTY})::int AS states_received,
       (SELECT count(DISTINCT x.st) FROM (
          SELECT r.ship_state AS st FROM requests r WHERE r.sender_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1
          UNION SELECT pc.home_state FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.requester_id = m.id AND r.status IN ${DONE} AND r.closed_at >= $1) x
        WHERE x.st IN ${IN_BEYOND})::int AS states_beyond
     FROM members m WHERE ${who}`, [since, ...params]);
  return rows;
}

const statsOf = (r, now) => ({
  mailed: r.mailed, received: r.received, wishesGranted: r.wishes_granted, reviews: r.reviews, helpful: r.helpful,
  thanks: r.thanks, posts: num(r.posts), saidHello: r.said_hello ? 1 : 0, gifts: r.gifts, memberOfWeek: r.member_of_week, welcomedBack: r.welcomed_back ? 1 : 0,
  years: yearsBetween(r.joined_on, now),
  topWished: r.top_wished, longWishes: r.long_wishes, firstPosts: r.first_posts, greatJob: r.great_job, kudos: r.kudos, hauls: r.hauls,
  uniqueWishes: r.unique_wishes, statesSent: r.states_sent, statesReceived: r.states_received, statesBeyond: r.states_beyond,
});

const stampOut = (s, on = null) => ({ id: s.id, name: s.name, group: s.group, says: s.says, place: PLACES[s.group]?.place, shape: PLACES[s.group]?.shape, ink: PLACES[s.group]?.ink, ...(on ? { on } : {}) });

/**
 * The day each earned Stamp was reached, for the dates in the Book Passport: the day of the Nth swap,
 * review or mark. Read fresh like everything else; an approximate date is better than none.
 */
async function stampDates(db, memberId, joinedOn, earned) {
  const need = {};
  for (const s of earned) need[s.stat] = Math.max(need[s.stat] || 0, s.at);
  const SQL = {
    mailed: `SELECT closed_at AS at FROM requests WHERE sender_id = $1 AND status IN ${DONE} ORDER BY closed_at`,
    received: `SELECT closed_at AS at FROM requests WHERE requester_id = $1 AND status IN ${DONE} ORDER BY closed_at`,
    wishesGranted: `SELECT r.closed_at AS at FROM requests r WHERE r.requester_id = $1 AND r.status IN ${DONE} AND r.wished_since IS NOT NULL ORDER BY r.closed_at`,
    reviews: `SELECT created_at AS at FROM reviews WHERE member_id = $1 AND NOT hidden AND char_length(coalesce(body, '')) >= ${Number(MEANINGFUL_REVIEW_CHARS)} ORDER BY created_at`,
    helpful: `SELECT h.created_at AS at FROM review_helpful h JOIN reviews v ON v.id = h.review_id WHERE v.member_id = $1 AND h.member_id <> $1 ORDER BY h.created_at`,
    thanks: `SELECT x.created_at AS at FROM post_thanks x JOIN forum_posts p ON p.id = x.post_id WHERE p.member_id = $1 AND x.member_id <> $1 ORDER BY x.created_at`,
    posts: `SELECT created_at AS at FROM forum_posts WHERE member_id = $1 AND NOT hidden ORDER BY created_at`,
    saidHello: `SELECT p.created_at AS at FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id JOIN forums f ON f.id = t.forum_id WHERE p.member_id = $1 AND f.slug = 'hello' ORDER BY p.created_at`,
    gifts: `SELECT created_at AS at FROM donations WHERE member_id = $1 ORDER BY created_at`,
    memberOfWeek: `SELECT created_at AS at FROM spotlights WHERE kind = 'member_week' AND member_id = $1 ORDER BY created_at`,
    welcomedBack: `SELECT welcomed_back_at AS at FROM members WHERE id = $1 AND welcomed_back_at IS NOT NULL`,
    topWished: `SELECT closed_at AS at FROM requests WHERE sender_id = $1 AND status IN ${DONE} AND top_wished ORDER BY closed_at`,
    longWishes: `SELECT closed_at AS at FROM requests WHERE sender_id = $1 AND status IN ${DONE} AND wished_since IS NOT NULL AND requested_at - wished_since >= interval '365 days' ORDER BY closed_at`,
    firstPosts: `SELECT r.closed_at AS at FROM requests r WHERE r.sender_id = $1 AND r.status IN ${DONE} ORDER BY r.closed_at`,
    greatJob: `SELECT closed_at AS at FROM requests WHERE sender_id = $1 AND great_job AND status IN ${DONE} ORDER BY closed_at`,
    kudos: `SELECT created_at AS at FROM kudos WHERE to_id = $1 ORDER BY created_at`,
    uniqueWishes: `SELECT closed_at AS at FROM requests WHERE sender_id = $1 AND status IN ${DONE} AND unique_wish ORDER BY closed_at`,
    statesSent: `SELECT min(closed_at) AS at FROM requests WHERE sender_id = $1 AND status IN ${DONE} AND ship_state IN ${IN_FIFTY} GROUP BY ship_state ORDER BY 1`,
    statesReceived: `SELECT min(r.closed_at) AS at FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.requester_id = $1 AND r.status IN ${DONE} AND pc.home_state IN ${IN_FIFTY} GROUP BY pc.home_state ORDER BY 1`,
    statesBeyond: `SELECT min(at) AS at FROM (SELECT closed_at AS at, ship_state AS st FROM requests WHERE sender_id = $1 AND status IN ${DONE}
                     UNION ALL SELECT r.closed_at, pc.home_state FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.requester_id = $1 AND r.status IN ${DONE}) x
                   WHERE st IN ${IN_BEYOND} GROUP BY st ORDER BY 1`,
    hauls: `SELECT created_at AS at FROM hauls WHERE member_id = $1 UNION ALL SELECT created_at FROM member_videos WHERE member_id = $1 AND status = 'shown' ORDER BY 1`,
  };
  const dates = {};
  for (const [stat, upTo] of Object.entries(need)) {
    if (stat === 'years') continue;
    if (!SQL[stat]) continue;
    const rows = await db.query(`${SQL[stat]} LIMIT ${Number(upTo)}`, [memberId]);
    dates[stat] = rows.map((r) => r.at && new Date(r.at).toISOString().slice(0, 10));
  }
  return (s) => {
    if (s.stat === 'years') {
      if (!joinedOn) return null;
      const j = new Date(joinedOn);
      return new Date(Date.UTC(j.getUTCFullYear() + s.at, j.getUTCMonth(), j.getUTCDate())).toISOString().slice(0, 10);
    }
    const list = dates[s.stat] || [];
    return list[Math.min(s.at, list.length) - 1] || null;
  };
}

/**
 * Standing in the club: finished swaps, years, and how many different established members have thanked
 * this member in any way (extra great job, tip of the hat, helpful review, thank-you or reaction on a post).
 */
export async function standingOf(db, memberId, now = new Date()) {
  const [r] = await db.query(
    `WITH givers AS (
       SELECT r.requester_id AS g, r.closed_at AS at FROM requests r WHERE r.sender_id = $1 AND r.great_job AND r.status IN ${DONE}
       UNION ALL SELECT k.from_id, k.created_at FROM kudos k WHERE k.to_id = $1
       UNION ALL SELECT h.member_id, h.created_at FROM review_helpful h JOIN reviews v ON v.id = h.review_id WHERE v.member_id = $1 AND NOT v.hidden
       UNION ALL SELECT x.member_id, x.created_at FROM post_thanks x JOIN forum_posts p ON p.id = x.post_id WHERE p.member_id = $1 AND NOT p.hidden
       UNION ALL SELECT re.member_id, re.created_at FROM reactions re JOIN forum_posts p ON re.kind = 'post' AND p.id = re.target_id WHERE p.member_id = $1 AND NOT p.hidden
       UNION ALL SELECT re.member_id, re.created_at FROM reactions re JOIN reviews v ON re.kind = 'review' AND v.id = re.target_id WHERE v.member_id = $1 AND NOT v.hidden)
     SELECT (SELECT count(DISTINCT gv.g) FROM givers gv JOIN members g ON g.id = gv.g WHERE gv.g <> $1 AND ${established('g', 'gv.at')})::int AS people,
            (SELECT count(*) FROM requests r WHERE (r.sender_id = $1 OR r.requester_id = $1) AND r.status IN ${DONE})::int AS swaps,
            (SELECT joined_on FROM members WHERE id = $1) AS joined_on`, [memberId]);
  const facts = { swaps: r.swaps, people: r.people, years: yearsBetween(r.joined_on, now) };
  return { ...standingFor(facts), ...facts };
}

/** A member's own Stamps, Book Passport, standing and Welcome Credits (for My Member Card and the Stamps page). */
export async function myStamps(db, memberId, now = new Date()) {
  const [r] = await counts(db, `m.id = $2`, [memberId]);
  if (!r) throw new ClubError('not_found', 404);
  const stats = statsOf(r, now);
  const { earned, next } = stampsFor(stats);
  const hon = one(await db.query(`SELECT honor_roll, nickname FROM members WHERE id = $1`, [memberId]));
  const dateOf = await stampDates(db, memberId, r.joined_on, earned);
  return {
    stats,
    nickname: hon?.nickname || null,
    stamps: earned.map((s) => stampOut(s, dateOf(s))),
    issued: r.joined_on ? new Date(r.joined_on).toISOString().slice(0, 10) : null,
    standing: await standingOf(db, memberId, now),
    next: next.filter((s) => !['memberOfWeek', 'years', 'welcomedBack'].includes(s.stat)).slice(0, 4).map((s) => ({ ...stampOut(s), have: s.have, toGo: s.toGo })),
    passport: passportFor(earned.length),
    welcome: await welcomeStatus(db, memberId),
    onHonorRoll: !!(hon?.honor_roll && hon?.nickname),
  };
}

/** A member's Stamps as others see them (by nickname): only if they chose to be on the Honor Roll. */
export async function memberStamps(db, nickname, now = new Date()) {
  const rows = await counts(db, `lower(m.nickname) = lower($2) AND m.honor_roll AND m.status = 'active'`, [String(nickname || '').slice(0, 30)]);
  if (!rows.length) throw new ClubError('not_found', 404);
  const { earned } = stampsFor(statsOf(rows[0], now));
  const dateOf = await stampDates(db, num(rows[0].id), rows[0].joined_on, earned);
  return { nickname: rows[0].nickname, since: rows[0].joined_on ? new Date(rows[0].joined_on).getUTCFullYear() : null, stamps: earned.map((s) => stampOut(s, dateOf(s))),
    passport: passportFor(earned.length), standing: await standingOf(db, num(rows[0].id), now) };
}

// ---------- The Honor Roll ----------

const PERIODS = { week: (now) => weekStart(now), month: (now) => monthStart(now), year: (now) => `${now.getUTCFullYear()}-01-01`, all: () => '1970-01-01' };
const LISTS = [
  ['mailed', 'Books mailed', 'book mailed', 'books mailed'],
  ['helpful', 'Most helpful reviewers', 'helpful mark', 'helpful marks'],
  ['thanks', 'Good neighbors in the forums', 'thank you', 'thank yous'],
  ['reviews', 'Reviews written', 'review', 'reviews'],
  ['received', 'Books received', 'book received', 'books received'],
];

/** The Honor Roll lists for a period. Only members who chose to be listed, with a nickname. */
export async function honorRolls(db, period = 'month', now = new Date(), limit = 10) {
  const p = PERIODS[period] ? period : 'month';
  const since = `${PERIODS[p](now)}T00:00:00Z`;
  const rows = await counts(db, `m.honor_roll AND m.nickname IS NOT NULL AND m.status = 'active'`, [], since);
  const lists = LISTS.map(([key, title, one1, many]) => ({
    key, title, one: one1, many,
    members: rows.filter((r) => num(r[key]) > 0).sort((a, b) => num(b[key]) - num(a[key]) || a.nickname.localeCompare(b.nickname))
      .slice(0, limit).map((r) => ({ nickname: r.nickname, count: num(r[key]) })),
  }));
  // Most Stamps (all time, whatever the period): the fullest Book Passports.
  let passports = [];
  if (p === 'all') {
    passports = rows.map((r) => ({ nickname: r.nickname, stamps: stampsFor(statsOf(r, now)).earned.length }))
      .filter((x) => x.stamps > 0).sort((a, b) => b.stamps - a.stamps || a.nickname.localeCompare(b.nickname)).slice(0, limit);
  }
  return { period: p, since: since.slice(0, 10), lists, passports };
}

// ---------- Helpful and Thank you ----------

/** Mark (or unmark) a review helpful. Not your own. Returns the review's count. */
export async function markHelpful(db, memberId, reviewId, on = true, now = new Date()) {
  const v = one(await db.query(`SELECT member_id FROM reviews WHERE id = $1 AND NOT hidden`, [reviewId]));
  if (!v) throw new ClubError('not_found', 404);
  if (num(v.member_id) === memberId) throw new ClubError('own_review');
  if (on) await db.query(`INSERT INTO review_helpful (review_id, member_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [reviewId, memberId, now]);
  else await db.query(`DELETE FROM review_helpful WHERE review_id = $1 AND member_id = $2`, [reviewId, memberId]);
  const c = one(await db.query(`SELECT count(*)::int AS n FROM review_helpful WHERE review_id = $1`, [reviewId]));
  return { helpful: c.n, marked: !!on };
}

/** Which reviews of a book the member has marked helpful. */
export async function myHelpful(db, memberId, workId) {
  const rows = await db.query(`SELECT h.review_id FROM review_helpful h JOIN reviews v ON v.id = h.review_id WHERE h.member_id = $1 AND v.work_id = $2`, [memberId, workId]);
  return rows.map((r) => num(r.review_id));
}

/** Thank (or un-thank) a forum post. Not your own. Returns the post's count. */
export async function thankPost(db, memberId, postId, on = true, now = new Date()) {
  const p = one(await db.query(`SELECT p.member_id FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id WHERE p.id = $1 AND NOT p.hidden AND NOT t.hidden`, [postId]));
  if (!p) throw new ClubError('not_found', 404);
  if (num(p.member_id) === memberId) throw new ClubError('own_post');
  if (on) await db.query(`INSERT INTO post_thanks (post_id, member_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [postId, memberId, now]);
  else await db.query(`DELETE FROM post_thanks WHERE post_id = $1 AND member_id = $2`, [postId, memberId]);
  const c = one(await db.query(`SELECT count(*)::int AS n FROM post_thanks WHERE post_id = $1`, [postId]));
  return { thanks: c.n, thanked: !!on };
}

// ---------- Spotlights ----------

const bookOf = async (db, workId) => one(await db.query(
  `SELECT w.id, w.title, w.author, (SELECT min(e.isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
          (SELECT count(*)::int FROM wishes x WHERE x.work_id = w.id) AS waiting
   FROM works w WHERE w.id = $1`, [workId]));
const bookOut = (b) => b && { workId: num(b.id), title: b.title, author: b.author, isbn: b.isbn, waiting: b.waiting };

/** Staff picks for the current periods, by kind. */
async function picks(db, now) {
  const want = Object.entries(SPOTLIGHTS).map(([k, s]) => [k, s.period(now)]);
  const rows = await db.query(
    `SELECT s.*, ${nick} AS name, m.nickname, m.honor_roll FROM spotlights s LEFT JOIN members m ON m.id = s.member_id
     WHERE ${want.map((_, i) => `(s.kind = $${2 * i + 1} AND s.period = $${2 * i + 2})`).join(' OR ')}`, want.flat());
  return Object.fromEntries(rows.map((r) => [r.kind, r]));
}

/** Member of the Week suggestions for staff: last week's most active members who chose the Honor Roll. */
export async function memberOfWeekSuggestions(db, now = new Date(), limit = 5) {
  const since = new Date(now.getTime() - 7 * 864e5).toISOString();
  const rows = await counts(db, `m.honor_roll AND m.nickname IS NOT NULL AND m.status = 'active'`, [], since);
  return rows.map((r) => ({ memberId: num(r.id), nickname: r.nickname, mailed: r.mailed, received: r.received, reviews: r.reviews, helpful: r.helpful, thanks: r.thanks, activity: weekActivity(r) }))
    .filter((r) => r.activity > 0).sort((a, b) => b.activity - a.activity || a.nickname.localeCompare(b.nickname)).slice(0, limit);
}

/**
 * This week at the club: Member of the Week, Book of the Day / Week / Month, Hot Topic and
 * Review of the Week. A staff pick wins; otherwise each is worked out from club activity.
 */
export async function spotlights(db, now = new Date()) {
  const chosen = await picks(db, now);
  const out = {};
  const ago = (days) => new Date(now.getTime() - days * 864e5).toISOString();

  // Member of the Week
  const mw = chosen.member_week;
  if (mw && mw.honor_roll && mw.nickname) out.memberOfWeek = { nickname: mw.nickname, note: mw.note, chosen: true };
  else {
    const top = (await memberOfWeekSuggestions(db, now, 1))[0];
    if (top) out.memberOfWeek = { nickname: top.nickname, note: `Mailed ${top.mailed} ${top.mailed === 1 ? 'book' : 'books'} this past week.`, chosen: false };
  }

  // Book of the Day: a staff pick, or a steady daily pick from well-liked books with a copy free now.
  if (chosen.book_day?.work_id) out.bookOfDay = { ...bookOut(await bookOf(db, chosen.book_day.work_id)), note: chosen.book_day.note, chosen: true };
  else {
    const pool = await db.query(
      `SELECT w.id FROM works w
       WHERE EXISTS (SELECT 1 FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE e.work_id = w.id AND pc.removed_at IS NULL
                       AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed')))
         AND coalesce((SELECT average FROM work_ratings wr WHERE wr.work_id = w.id), 4) >= 4
       ORDER BY w.id LIMIT 500`);
    const pick = dailyPick(pool.map((r) => num(r.id)), now);
    if (pick) out.bookOfDay = { ...bookOut(await bookOf(db, pick)), note: 'A copy is on a member’s shelf right now.', chosen: false };
  }

  // Book of the Week: the most swapped in the last 7 days.
  if (chosen.book_week?.work_id) out.bookOfWeek = { ...bookOut(await bookOf(db, chosen.book_week.work_id)), note: chosen.book_week.note, chosen: true };
  else {
    const w = one(await db.query(
      `SELECT e.work_id, count(*)::int AS n FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn
       WHERE r.requested_at >= $1 AND r.status NOT IN ('declined', 'canceled_by_requester', 'canceled_by_sender', 'expired')
       GROUP BY e.work_id ORDER BY n DESC, e.work_id LIMIT 1`, [ago(7)]));
    if (w) out.bookOfWeek = { ...bookOut(await bookOf(db, w.work_id)), note: `Requested ${w.n} ${w.n === 1 ? 'time' : 'times'} this week.`, chosen: false };
  }

  // Book of the Month: the most reviewed and best rated since the 1st (at least 2 reviews), else the most wished.
  if (chosen.book_month?.work_id) out.bookOfMonth = { ...bookOut(await bookOf(db, chosen.book_month.work_id)), note: chosen.book_month.note, chosen: true };
  else {
    const m = one(await db.query(
      `SELECT work_id, count(*)::int AS n, round(avg(rating)::numeric, 1) AS avg FROM reviews WHERE NOT hidden AND created_at >= $1
       GROUP BY work_id HAVING count(*) >= 2 ORDER BY avg DESC, n DESC, work_id LIMIT 1`, [`${monthStart(now)}T00:00:00Z`]));
    if (m) out.bookOfMonth = { ...bookOut(await bookOf(db, m.work_id)), note: `Rated ${Number(m.avg)} of 5 by ${m.n} members this month.`, chosen: false };
    else {
      const w = one(await db.query(`SELECT work_id, count(*)::int AS n FROM wishes GROUP BY work_id ORDER BY n DESC, work_id LIMIT 1`));
      if (w) out.bookOfMonth = { ...bookOut(await bookOf(db, w.work_id)), note: `${w.n} ${w.n === 1 ? 'member is' : 'members are'} waiting for a copy.`, chosen: false };
    }
  }

  // Hot Topic: the forum topic with the most different members posting in the last 7 days.
  const topicOut = async (id, note, isChosen) => {
    const t = one(await db.query(
      `SELECT t.id, t.title, f.name AS forum, (SELECT count(*)::int - 1 FROM forum_posts p WHERE p.topic_id = t.id AND NOT p.hidden) AS replies
       FROM forum_topics t JOIN forums f ON f.id = t.forum_id WHERE t.id = $1 AND NOT t.hidden`, [id]));
    return t && { topicId: num(t.id), title: t.title, forum: t.forum, replies: Math.max(0, t.replies), note, chosen: isChosen };
  };
  if (chosen.topic_week?.topic_id) out.hotTopic = await topicOut(chosen.topic_week.topic_id, chosen.topic_week.note, true);
  if (!out.hotTopic) {
    const t = one(await db.query(
      `SELECT p.topic_id, count(DISTINCT p.member_id)::int AS people FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id
       WHERE p.created_at >= $1 AND NOT p.hidden AND NOT t.hidden GROUP BY p.topic_id ORDER BY people DESC, max(p.created_at) DESC LIMIT 1`, [ago(7)]));
    if (t) out.hotTopic = await topicOut(t.topic_id, `${t.people} ${t.people === 1 ? 'member' : 'members'} talking this week.`, false);
  }

  // Review of the Week: the review marked helpful most this week (or the staff pick).
  const reviewOut = async (id, note, isChosen) => {
    const v = one(await db.query(
      `SELECT v.id, v.rating, v.body, v.work_id, ${nick} AS by, (SELECT count(*)::int FROM review_helpful h WHERE h.review_id = v.id) AS helpful
       FROM reviews v JOIN members m ON m.id = v.member_id WHERE v.id = $1 AND NOT v.hidden`, [id]));
    if (!v) return null;
    const body = String(v.body || '');
    return { reviewId: num(v.id), rating: v.rating, excerpt: body.length > 280 ? body.slice(0, 277).replace(/\s+\S*$/, '') + '…' : body, by: v.by, helpful: v.helpful, book: bookOut(await bookOf(db, v.work_id)), note, chosen: isChosen };
  };
  if (chosen.review_week?.review_id) out.reviewOfWeek = await reviewOut(chosen.review_week.review_id, chosen.review_week.note, true);
  if (!out.reviewOfWeek) {
    const v = one(await db.query(
      `SELECT h.review_id, count(*)::int AS n FROM review_helpful h JOIN reviews v ON v.id = h.review_id
       WHERE h.created_at >= $1 AND NOT v.hidden AND char_length(coalesce(v.body, '')) >= $2 GROUP BY h.review_id ORDER BY n DESC, h.review_id LIMIT 1`, [ago(7), MEANINGFUL_REVIEW_CHARS]));
    if (v) out.reviewOfWeek = await reviewOut(v.review_id, null, false);
  }
  // Pictures staff added to a chosen spotlight, and Member of the Week's Stamps and standing.
  const KEY = { member_week: 'memberOfWeek', book_day: 'bookOfDay', book_week: 'bookOfWeek', book_month: 'bookOfMonth', topic_week: 'hotTopic', review_week: 'reviewOfWeek' };
  for (const [kind, key] of Object.entries(KEY)) {
    if (out[key]?.chosen && chosen[kind]?.photo_id) out[key].photoId = num(chosen[kind].photo_id);
  }
  if (out.memberOfWeek) {
    try {
      const ms = await memberStamps(db, out.memberOfWeek.nickname, now);
      out.memberOfWeek.stamps = ms.stamps.length;
      out.memberOfWeek.standing = ms.standing.name;
    } catch { /* not listed */ }
  }
  return out;
}

/**
 * Staff choose a spotlight for the current period. Member of the Week also gets
 * MEMBER_OF_WEEK_CREDITS Book Credit(s), once per week (the ledger refuses a second).
 */
export async function chooseSpotlight(db, staffId, body = {}, now = new Date()) {
  const kind = String(body.kind || '');
  if (!SPOTLIGHTS[kind]) throw new ClubError('bad_request');
  const note = String(body.note || '').replace(/\r/g, '').trim().slice(0, 300);
  if (note.length < 3) throw new ClubError('note_needed');
  const period = SPOTLIGHTS[kind].period(now);
  let id = num(body.id);
  if (body.isbn && kind.startsWith('book_')) {
    // Staff can name a book by its ISBN (10 or 13 digits) instead of its number.
    const isbn = toIsbn13(body.isbn);
    const w = isbn && one(await db.query(`SELECT work_id FROM editions WHERE isbn = $1`, [isbn]));
    if (!w) throw new ClubError('not_found', 404);
    id = num(w.work_id);
  }
  if (!Number.isInteger(id) || id <= 0) throw new ClubError('bad_request');
  const col = kind === 'member_week' ? 'member_id' : kind === 'topic_week' ? 'topic_id' : kind === 'review_week' ? 'review_id' : 'work_id';
  const exists = {
    member_id: `SELECT 1 FROM members WHERE id = $1 AND status = 'active' AND honor_roll AND nickname IS NOT NULL`,
    topic_id: `SELECT 1 FROM forum_topics WHERE id = $1 AND NOT hidden`,
    review_id: `SELECT 1 FROM reviews WHERE id = $1 AND NOT hidden`,
    work_id: `SELECT 1 FROM works WHERE id = $1`,
  }[col];
  if (!one(await db.query(exists, [id]))) throw new ClubError(col === 'member_id' ? 'not_on_honor_roll' : 'not_found', col === 'member_id' ? 400 : 404);
  return db.tx(async (t) => {
    await t.query(
      `INSERT INTO spotlights (kind, period, ${col}, note, chosen_by, created_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (kind, period) DO UPDATE SET ${['member_id', 'work_id', 'topic_id', 'review_id'].map((c) => `${c} = ${c === col ? '$3' : 'NULL'}`).join(', ')}, note = $4, chosen_by = $5, created_at = $6`,
      [kind, period, id, note, staffId, now]);
    let credited = 0;
    if (kind === 'member_week' && MEMBER_OF_WEEK_CREDITS > 0) {
      // One credit per week, to whoever holds the spotlight first (a change of pick doesn't pay twice).
      const ref = `member_week:${period}`;
      const got = await t.query(
        `INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref, created_at) VALUES ($1, 'credit', $2, 'member_of_week', $3, $4)
         ON CONFLICT DO NOTHING RETURNING id`, [id, MEMBER_OF_WEEK_CREDITS, ref, now]);
      credited = got.length ? MEMBER_OF_WEEK_CREDITS : 0;
    }
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`,
      [staffId, `spotlight_${kind}`, kind === 'member_week' ? id : null, `${col} ${id}`, note]);
    return { kind, period, credited };
  });
}

// ---------- Welcome Credits ----------

// One home, however the street line is typed: letters and digits of line 1, plus the 5-digit ZIP.
const addrKey = (x) => `(lower(regexp_replace(${x}.line1, '[^A-Za-z0-9]', '', 'g')) || left(${x}.zip, 5))`;

/** The facts behind a member's Welcome Credits. */
export async function welcomeStatus(db, memberId) {
  const m = one(await db.query(`SELECT bonus_eligible, bonus_given_at FROM members WHERE id = $1`, [memberId]));
  if (!m) return { eligible: false };
  // Posted: books on the shelf now, plus books that went out in a finished swap.
  const posted = one(await db.query(
    `SELECT count(*)::int AS n FROM posted_copies pc WHERE pc.member_id = $1
       AND (pc.removed_at IS NULL OR EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ${DONE}))`, [memberId])).n;
  const firstMailedOk = !!one(await db.query(
    `SELECT 1 FROM requests r JOIN members q ON q.id = r.requester_id
     LEFT JOIN member_addresses a ON a.member_id = r.sender_id
     LEFT JOIN member_addresses qa ON qa.member_id = r.requester_id
     WHERE r.sender_id = $1 AND r.status = 'received'
       AND q.joined_on <= (r.closed_at)::date - ${Number(WELCOME.requesterDaysInClub)}
       AND (a.member_id IS NULL OR qa.member_id IS NULL OR
            ${addrKey('a')} <> ${addrKey('qa')})
     LIMIT 1`, [memberId]));
  return welcomeSteps({ eligible: !!m.bonus_eligible, given: !!m.bonus_given_at, posted, firstMailedOk });
}

/**
 * Add the Welcome Credits once every step is done. Called after a book the member mailed is marked
 * received and after they post a book. Once per member, and once per mailing address.
 */
export async function maybeGiveWelcomeCredits(db, memberId, now = new Date()) {
  const s = await welcomeStatus(db, memberId);
  if (!s.eligible || s.given || !s.ready) return { given: false };
  // New accounts wait for the team's look (one account per person) before their Welcome Credits.
  const r = one(await db.query(`SELECT review_status FROM members WHERE id = $1`, [memberId]));
  if (r && ['pending', 'duplicate'].includes(r.review_status)) return { given: false, reason: 'under_review' };
  return db.tx(async (t) => {
    // One welcome per home: another member at this address already had theirs.
    const dup = one(await t.query(
      `SELECT 1 FROM member_addresses a JOIN member_addresses b ON ${addrKey('b')} = ${addrKey('a')}
       JOIN members o ON o.id = b.member_id
       WHERE a.member_id = $1 AND b.member_id <> $1 AND o.bonus_given_at IS NOT NULL LIMIT 1`, [memberId]));
    if (dup) return { given: false, reason: 'address_had_welcome' };
    const got = await t.query(`UPDATE members SET bonus_given_at = $2 WHERE id = $1 AND bonus_given_at IS NULL AND status = 'active' RETURNING id`, [memberId, now]);
    if (!got.length) return { given: false };
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, created_at) VALUES ($1, 'credit', $2, 'new_member_bonus', $3)`, [memberId, WELCOME.credits, now]);
    return { given: true, credits: WELCOME.credits };
  });
}

export { STAMPS };
