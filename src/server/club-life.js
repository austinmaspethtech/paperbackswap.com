// The club, grown up: page tips, kudos and standing, the standing thank-you credit, the mug list,
// the Guestbook, the Photo Album, Mailbox Day hauls, Member Videos and PBS Creators, Book Club groups,
// Gatherings, the Home stats band, members here now, On this day, and Members like you.
// See docs/features/club-life.md. Rules and limits: src/lib/club-life.js and src/lib/rewards.js.
import { ClubError, one, num } from './db.js';
import { readPhoto } from './community-fun.js';
import { standingOf } from './rewards.js';
import { STANDING, STANDING_THANKS, MUG, ESTABLISHED } from '../lib/rewards.js';
import { PHOTOS } from '../lib/community-fun.js';
import { cleanText } from '../lib/feeling.js';
import { regionOf, regionSummary } from '../lib/regions.js';
import { LIFE, youtubeId, HOME_STATS } from '../lib/club-life.js';

const DONE = `('received', 'received_with_problem')`;
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const name = (a = 'm') => `coalesce(${a}.nickname, ${a}.first_name)`;
const log = (t, staffId, action, memberId, target, note) =>
  t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [staffId, action, memberId ?? null, target, note]);
const needNote = (note) => { const n = String(note || '').trim(); if (n.length < 3) throw new ClubError('note_needed'); return n; };

/** Is this member established (in the club 30+ days with a finished swap)? */
async function isEstablished(db, memberId, now) {
  const r = one(await db.query(
    `SELECT m.joined_on <= ($2::timestamptz)::date - $3::int AS old_enough,
            (SELECT count(*) FROM requests r WHERE (r.sender_id = m.id OR r.requester_id = m.id) AND r.status IN ${DONE})::int AS swaps
     FROM members m WHERE m.id = $1 AND m.status = 'active'`, [memberId, now, ESTABLISHED.daysInClub]));
  return !!r && r.old_enough && r.swaps >= ESTABLISHED.finishedSwaps;
}

// ---------- Page tips (the friendly helper) ----------

/** On or off: the member's choice, or by default on for new members and off for members from the old site. */
export async function pageTips(db, memberId) {
  const r = one(await db.query(`SELECT page_tips, legacy_id FROM members WHERE id = $1`, [memberId]));
  if (!r) throw new ClubError('not_found', 404);
  return { on: r.page_tips ?? r.legacy_id == null, chosen: r.page_tips != null };
}
export async function setPageTips(db, memberId, on) {
  await db.query(`UPDATE members SET page_tips = $2 WHERE id = $1`, [memberId, !!on]);
  return pageTips(db, memberId);
}

// ---------- Kudos and standing ----------

/** Tip your hat to another member: once a year per member, only from established members, never yourself. */
export async function giveKudos(db, memberId, nickname, note, now = new Date()) {
  const to = one(await db.query(`SELECT id FROM members WHERE lower(nickname) = lower($1) AND status = 'active'`, [String(nickname || '').slice(0, 30)]));
  if (!to) throw new ClubError('not_found', 404);
  if (num(to.id) === memberId) throw new ClubError('own_kudos');
  if (!(await isEstablished(db, memberId, now))) throw new ClubError('not_established');
  const got = await db.query(`INSERT INTO kudos (from_id, to_id, year, note, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING to_id`,
    [memberId, num(to.id), now.getUTCFullYear(), cleanText(note, 200) || null, now]);
  if (!got.length) throw new ClubError('kudos_given', 409);
  return { given: true };
}

/** Someone's standing as others see it (for posts and member pages). By nickname. */
export async function standingByNickname(db, nickname, now = new Date()) {
  const m = one(await db.query(`SELECT id FROM members WHERE lower(nickname) = lower($1) AND status = 'active'`, [String(nickname || '').slice(0, 30)]));
  if (!m) throw new ClubError('not_found', 404);
  const s = await standingOf(db, num(m.id), now);
  return { name: s.name, level: s.level };
}

/** Standing for many posters at once (forum topics): { [memberId]: 'Trusted Member' }, only above plain Member. */
export async function standingsFor(db, memberIds, now = new Date()) {
  const out = {};
  for (const id of [...new Set(memberIds.map(Number))].slice(0, 60)) {
    const s = await standingOf(db, id, now);
    if (s.level > 0) out[id] = s.name;
  }
  return out;
}

// ---------- The standing thank-you credit (rare, staff-capped) ----------

/** Staff: members at the top standing who haven't had this year's thank-you credit. */
export async function standingThanksList(db, now = new Date()) {
  const year = now.getUTCFullYear();
  const minLevel = STANDING.findIndex((s) => s.id === STANDING_THANKS.minLevel);
  const rows = await db.query(
    `SELECT m.id, ${name()} AS name FROM members m
     WHERE m.status = 'active' AND m.joined_on <= ($1::timestamptz)::date - 365
       AND (SELECT count(*) FROM requests r WHERE (r.sender_id = m.id OR r.requester_id = m.id) AND r.status IN ${DONE}) >= $2
       AND NOT EXISTS (SELECT 1 FROM standing_thanks s WHERE s.member_id = m.id AND s.year = $3)
     ORDER BY m.id LIMIT 200`, [now, STANDING[minLevel].swaps, year]);
  const out = [];
  for (const r of rows) {
    const s = await standingOf(db, num(r.id), now);
    if (s.level >= minLevel) out.push({ memberId: num(r.id), name: r.name, standing: s.name, swaps: s.swaps, people: s.people });
  }
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM standing_thanks WHERE created_at >= date_trunc('month', $1::timestamptz)`, [now]);
  return { members: out, givenThisMonth: n, perMonth: STANDING_THANKS.perMonth, credits: STANDING_THANKS.credits };
}

/** Staff give the standing thank-you: 1 Book Credit, once a member a year, at most perMonth a month. Logged. */
export async function giveStandingThanks(db, staffId, memberId, note, now = new Date()) {
  const n = needNote(note);
  const minLevel = STANDING.findIndex((s) => s.id === STANDING_THANKS.minLevel);
  const s = await standingOf(db, memberId, now);
  if (s.level < minLevel) throw new ClubError('not_eligible');
  return db.tx(async (t) => {
    await t.query(`SELECT pg_advisory_xact_lock(204001)`);
    const [{ c }] = await t.query(`SELECT count(*)::int AS c FROM standing_thanks WHERE created_at >= date_trunc('month', $1::timestamptz)`, [now]);
    if (c >= STANDING_THANKS.perMonth) throw new ClubError('monthly_cap');
    const ins = await t.query(`INSERT INTO standing_thanks (member_id, year, staff_id, note, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING member_id`,
      [memberId, now.getUTCFullYear(), staffId, n, now]);
    if (!ins.length) throw new ClubError('already_given', 409);
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, created_at) VALUES ($1, 'credit', $2, 'standing_thanks', $3)`, [memberId, STANDING_THANKS.credits, now]);
    await log(t, staffId, 'standing_thanks', memberId, `standing thanks ${now.getUTCFullYear()}`, n);
    return { given: STANDING_THANKS.credits };
  });
}

// ---------- The mug list (thank-you gifts sent by hand) ----------

export async function mugList(db, now = new Date()) {
  const on = one(await db.query(`SELECT value FROM site_settings WHERE name = 'mug_list'`))?.value === 'on';
  if (!on) return { on: false, members: [] };
  const rows = await db.query(
    `SELECT m.id, ${name()} AS name, m.joined_on FROM members m
     WHERE m.status = 'active' AND m.joined_on <= ($1::timestamptz)::date - make_interval(years => $2::int)
       AND NOT EXISTS (SELECT 1 FROM gifts_sent g WHERE g.member_id = m.id AND g.kind = 'mug')
     ORDER BY m.joined_on, m.id LIMIT 100`, [now, MUG.years]);
  return { on: true, years: MUG.years, members: rows.map((r) => ({ memberId: num(r.id), name: r.name, since: day(r.joined_on) })) };
}
export async function setMugList(db, staffId, on, note) {
  const n = needNote(note);
  await db.tx(async (t) => {
    await t.query(`INSERT INTO site_settings (name, value, updated_by, updated_at) VALUES ('mug_list', $1, $2, now())
                   ON CONFLICT (name) DO UPDATE SET value = $1, updated_by = $2, updated_at = now()`, [on ? 'on' : 'off', staffId]);
    await log(t, staffId, 'mug_list', null, on ? 'on' : 'off', n);
  });
  return { on: !!on };
}
export async function markMugSent(db, staffId, memberId, note, now = new Date()) {
  return db.tx(async (t) => {
    const r = await t.query(`INSERT INTO gifts_sent (member_id, kind, staff_id, note, sent_at) VALUES ($1, 'mug', $2, $3, $4) ON CONFLICT DO NOTHING RETURNING member_id`,
      [memberId, staffId, String(note || '').trim() || null, now]);
    if (!r.length) throw new ClubError('already_given', 409);
    await log(t, staffId, 'mug_sent', memberId, 'mug', String(note || '').trim() || 'Mug mailed');
    return { sent: true };
  });
}

// ---------- The Guestbook ----------

export async function guestbook(db, limit = 40) {
  const rows = await db.query(
    `SELECT g.id, g.body, g.created_at, ${name()} AS by, a.state FROM guestbook g JOIN members m ON m.id = g.member_id
       LEFT JOIN member_addresses a ON a.member_id = m.id
     WHERE NOT g.hidden ORDER BY g.created_at DESC LIMIT $1`, [Math.min(Math.max(Number(limit) || 40, 1), 100)]);
  return rows.map((r) => ({ id: num(r.id), body: r.body, by: r.by, state: r.state ? String(r.state).trim() : null, on: day(r.created_at) }));
}
export async function signGuestbook(db, memberId, text, now = new Date()) {
  const body = cleanText(text, 200).replace(/\n+/g, ' ');
  if (body.length < 2) throw new ClubError('note_length');
  const recent = one(await db.query(`SELECT 1 FROM guestbook WHERE member_id = $1 AND created_at > $2`, [memberId, new Date(now - LIFE.guestbookEveryHours * 36e5)]));
  if (recent) throw new ClubError('guestbook_once');
  const r = one(await db.query(`INSERT INTO guestbook (member_id, body, created_at) VALUES ($1, $2, $3) RETURNING id`, [memberId, body, now]));
  return { id: num(r.id) };
}
export async function reportGuestbook(db, memberId, id, now = new Date()) {
  const r = await db.query(`UPDATE guestbook SET reported_at = coalesce(reported_at, $2) WHERE id = $1 AND NOT hidden RETURNING id`, [id, now]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { reported: true };
}
export async function guestbookQueue(db) {
  const rows = await db.query(`SELECT g.id, g.body, ${name()} AS by, g.reported_at FROM guestbook g JOIN members m ON m.id = g.member_id
                               WHERE g.reported_at IS NOT NULL AND NOT g.hidden ORDER BY g.reported_at LIMIT 50`);
  return rows.map((r) => ({ id: num(r.id), body: r.body, by: r.by, reportedOn: day(r.reported_at) }));
}
export async function decideGuestbook(db, staffId, id, hide, note) {
  const n = needNote(note);
  return db.tx(async (t) => {
    const r = one(await t.query(`UPDATE guestbook SET hidden = $2, reported_at = CASE WHEN $2 THEN reported_at ELSE NULL END WHERE id = $1 RETURNING member_id`, [id, !!hide]));
    if (!r) throw new ClubError('not_found', 404);
    await log(t, staffId, hide ? 'hide_guestbook' : 'keep_guestbook', num(r.member_id), `guestbook ${id}`, n);
    return { hidden: !!hide };
  });
}

// ---------- Photos: the Album, Mailbox Day hauls and Gatherings ----------

/** Add one photo (album, haul or gathering). Held for staff; people in it must have agreed. */
async function addPhoto(t, memberId, purpose, body, now, extra = {}) {
  const { mime, bytes } = readPhoto(body.data);
  const alt = cleanText(body.alt, 200);
  if (alt.length < 3) throw new ClubError('alt_needed');
  if (body.people === 'yes' && body.peopleOk !== true) throw new ClubError('consent_needed');
  await t.query(`SELECT id FROM members WHERE id = $1 FOR UPDATE`, [memberId]);
  const today = one(await t.query(`SELECT count(*)::int AS n FROM photos WHERE member_id = $1 AND created_at > $2`, [memberId, new Date(now.getTime() - 864e5)])).n;
  if (today >= PHOTOS.perMemberPerDay) throw new ClubError('too_many_photos');
  const r = one(await t.query(
    `INSERT INTO photos (member_id, purpose, mime, bytes, alt, caption, people_ok, haul_id, gathering_id, request_id, share_feed, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', $12) RETURNING id`,
    [memberId, purpose, mime, bytes, alt, cleanText(body.caption, 200) || null, body.peopleOk === true, extra.haulId ?? null, extra.gatheringId ?? null,
      extra.requestId ?? null, extra.share === true, now]));
  return num(r.id);
}

export async function addAlbumPhoto(db, memberId, body = {}, now = new Date()) {
  return db.tx(async (t) => ({ photoId: await addPhoto(t, memberId, 'album', body, now), status: 'pending' }));
}

/** The Photo Album: approved photos from the album, hauls and gatherings, newest first. */
export async function album(db, { limit = 24, before = null } = {}) {
  const rows = await db.query(
    `SELECT ph.id, ph.alt, ph.caption, ph.purpose, ph.reviewed_at, ${name()} AS by, g.title AS gathering
     FROM photos ph JOIN members m ON m.id = ph.member_id LEFT JOIN gatherings g ON g.id = ph.gathering_id
     WHERE ph.status = 'approved' AND ph.purpose IN ('album', 'gathering', 'haul') ${before ? 'AND ph.id < $2' : ''}
     ORDER BY ph.id DESC LIMIT $1`, before ? [Math.min(Number(limit) || 24, 60), Number(before)] : [Math.min(Number(limit) || 24, 60)]);
  return rows.map((r) => ({ id: num(r.id), alt: r.alt, caption: r.caption, kind: r.purpose, by: r.by, gathering: r.gathering, on: day(r.reviewed_at) }));
}

/** Mailbox Day: a haul of books that arrived, with up to 3 photos. Linked to books the member received. */
export async function postHaul(db, memberId, body = {}, now = new Date()) {
  const photos = Array.isArray(body.photos) ? body.photos.slice(0, PHOTOS.perPost) : [];
  if (!photos.length) throw new ClubError('photo_needed');
  const workIds = [...new Set((Array.isArray(body.workIds) ? body.workIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
  return db.tx(async (t) => {
    const h = one(await t.query(`INSERT INTO hauls (member_id, caption, created_at) VALUES ($1, $2, $3) RETURNING id`, [memberId, cleanText(body.caption, 500) || null, now]));
    const haulId = num(h.id);
    if (workIds.length) {
      // Only books this member actually received through the club.
      await t.query(
        `INSERT INTO haul_books (haul_id, work_id)
         SELECT DISTINCT $1::bigint, e.work_id FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn
         WHERE r.requester_id = $2 AND r.status IN ${DONE} AND e.work_id = ANY($3::bigint[])`, [haulId, memberId, workIds]);
    }
    for (const p of photos) await addPhoto(t, memberId, 'haul', { ...p, caption: null }, now, { haulId });
    return { haulId, status: 'pending' };
  });
}

/** Books a member received in the last 60 days, to tag in a haul. */
export async function haulCandidates(db, memberId, now = new Date()) {
  const rows = await db.query(
    `SELECT DISTINCT ON (e.work_id) e.work_id, w.title, r.closed_at FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id
       JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.requester_id = $1 AND r.status IN ${DONE} AND r.closed_at > $2 ORDER BY e.work_id, r.closed_at DESC`, [memberId, new Date(now - 60 * 864e5)]);
  return rows.map((r) => ({ workId: num(r.work_id), title: r.title }));
}

/** Recent hauls with at least one approved photo. */
export async function hauls(db, limit = 12) {
  const rows = await db.query(
    `SELECT h.id, h.caption, h.created_at, ${name()} AS by,
            (SELECT array_agg(ph.id ORDER BY ph.id) FROM photos ph WHERE ph.haul_id = h.id AND ph.status = 'approved') AS photo_ids,
            (SELECT array_agg(ph.alt ORDER BY ph.id) FROM photos ph WHERE ph.haul_id = h.id AND ph.status = 'approved') AS alts,
            (SELECT json_agg(json_build_object('title', w.title, 'isbn', (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id))) FROM haul_books hb JOIN works w ON w.id = hb.work_id WHERE hb.haul_id = h.id) AS books
     FROM hauls h JOIN members m ON m.id = h.member_id
     WHERE EXISTS (SELECT 1 FROM photos ph WHERE ph.haul_id = h.id AND ph.status = 'approved')
     ORDER BY h.id DESC LIMIT $1`, [Math.min(Number(limit) || 12, 50)]);
  const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.replace(/^\{|\}$/g, '').split(',').filter(Boolean) : []);
  return rows.map((r) => {
    const ids = arr(r.photo_ids).map(Number), alts = arr(r.alts);
    const books = typeof r.books === 'string' ? JSON.parse(r.books) : r.books || [];
    return { id: num(r.id), by: r.by, caption: r.caption, on: day(r.created_at), photos: ids.map((id, i) => ({ id, alt: alts[i] || '' })), books };
  });
}

// ---------- Member Videos and PBS Creators ----------

export async function submitVideo(db, memberId, body = {}, now = new Date()) {
  const id = youtubeId(body.url);
  if (!id) throw new ClubError('bad_video');
  const title = cleanText(body.title, 120);
  if (title.length < 3) throw new ClubError('title_needed');
  if (body.mine !== true) throw new ClubError('own_video_only');
  const kind = ['haul', 'review', 'other'].includes(body.kind) ? body.kind : 'haul';
  const waiting = one(await db.query(`SELECT count(*)::int AS n FROM member_videos WHERE member_id = $1 AND status = 'waiting'`, [memberId])).n;
  if (waiting >= LIFE.videosWaiting) throw new ClubError('videos_waiting');
  const r = await db.query(`INSERT INTO member_videos (member_id, youtube_id, title, kind, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING id`,
    [memberId, id, title, kind, now]);
  if (!r.length) throw new ClubError('already_sent', 409);
  return { id: num(r[0].id), status: 'waiting' };
}
export async function videos(db, limit = 12) {
  const rows = await db.query(
    `SELECT v.id, v.youtube_id, v.title, v.kind, v.decided_at, ${name()} AS by FROM member_videos v JOIN members m ON m.id = v.member_id
     WHERE v.status = 'shown' AND m.status = 'active' ORDER BY v.decided_at DESC, v.id DESC LIMIT $1`, [Math.min(Number(limit) || 12, 50)]);
  return rows.map((r) => ({ id: num(r.id), youtubeId: r.youtube_id, title: r.title, kind: r.kind, by: r.by, on: day(r.decided_at) }));
}
export async function setCreator(db, memberId, on) {
  await db.query(`UPDATE members SET creator_public = $2 WHERE id = $1`, [memberId, !!on]);
  return { on: !!on };
}
/** The PBS Creators page: members who chose to be listed and have at least one video shown. */
export async function creators(db) {
  const rows = await db.query(
    `SELECT m.id, m.nickname, m.joined_on, count(v.id)::int AS n, max(v.decided_at) AS latest,
            (SELECT v2.youtube_id FROM member_videos v2 WHERE v2.member_id = m.id AND v2.status = 'shown' ORDER BY v2.decided_at DESC LIMIT 1) AS newest
     FROM members m JOIN member_videos v ON v.member_id = m.id AND v.status = 'shown'
     WHERE m.creator_public AND m.nickname IS NOT NULL AND m.status = 'active' GROUP BY m.id ORDER BY latest DESC LIMIT 100`);
  return rows.map((r) => ({ nickname: r.nickname, since: r.joined_on ? new Date(r.joined_on).getUTCFullYear() : null, videos: r.n, newest: r.newest }));
}
export async function videoQueue(db) {
  const rows = await db.query(`SELECT v.id, v.youtube_id, v.title, v.kind, ${name()} AS by, v.created_at FROM member_videos v JOIN members m ON m.id = v.member_id
                               WHERE v.status = 'waiting' ORDER BY v.created_at LIMIT 50`);
  return rows.map((r) => ({ id: num(r.id), youtubeId: r.youtube_id, title: r.title, kind: r.kind, by: r.by, sentOn: day(r.created_at) }));
}
export async function decideVideo(db, staffId, id, status, note, now = new Date()) {
  if (!['shown', 'not_shown'].includes(status)) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const r = one(await t.query(`UPDATE member_videos SET status = $2, decided_by = $3, decided_at = $4 WHERE id = $1 RETURNING member_id`, [id, status, staffId, now]));
    if (!r) throw new ClubError('not_found', 404);
    await log(t, staffId, status === 'shown' ? 'show_video' : 'hide_video', num(r.member_id), `video ${id}`, String(note || '').trim() || (status === 'shown' ? 'Shown' : 'Not shown'));
    return { status };
  });
}

// ---------- Book Club groups ----------

export async function clubGroups(db, memberId = null) {
  const rows = await db.query(
    `SELECT f.id, f.slug, f.name, f.blurb,
            (SELECT count(*) FROM club_members c WHERE c.forum_id = f.id)::int AS members,
            (SELECT count(*) FROM forum_topics t WHERE t.forum_id = f.id AND NOT t.hidden)::int AS topics,
            ($1::bigint IS NOT NULL AND EXISTS (SELECT 1 FROM club_members c WHERE c.forum_id = f.id AND c.member_id = $1)) AS joined
     FROM forums f WHERE f.is_club ORDER BY f.sort, f.name`, [memberId]);
  return rows.map((r) => ({ id: num(r.id), slug: r.slug, name: r.name, blurb: r.blurb, members: r.members, topics: r.topics, joined: r.joined }));
}
export async function joinGroup(db, memberId, slug, on = true) {
  const f = one(await db.query(`SELECT id FROM forums WHERE slug = $1 AND is_club`, [String(slug || '')]));
  if (!f) throw new ClubError('not_found', 404);
  if (on) await db.query(`INSERT INTO club_members (forum_id, member_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [f.id, memberId]);
  else await db.query(`DELETE FROM club_members WHERE forum_id = $1 AND member_id = $2`, [f.id, memberId]);
  return { joined: !!on };
}

// ---------- Gatherings ----------

const STATES = /^[A-Z]{2}$/;
export async function proposeGathering(db, memberId, body = {}, now = new Date()) {
  if (body.publicPlace !== true) throw new ClubError('public_place_only');
  const g = {
    title: cleanText(body.title, 100), venue: cleanText(body.venue, 120), city: cleanText(body.city, 60),
    state: String(body.state || '').trim().toUpperCase(), details: cleanText(body.details, 1000) || null, starts: new Date(body.startsAt),
  };
  if (g.title.length < 4 || g.venue.length < 3 || g.city.length < 2 || !STATES.test(g.state)) throw new ClubError('gathering_incomplete');
  if (!(g.starts > now) || g.starts - now > LIFE.gatheringMaxDaysAhead * 864e5) throw new ClubError('bad_date');
  // A street number in the venue looks like a home address: ask for the place's name instead.
  if (/\b\d{2,6}\s+[A-Za-z]/.test(g.venue)) throw new ClubError('venue_name_only');
  const waiting = one(await db.query(`SELECT count(*)::int AS n FROM gatherings WHERE member_id = $1 AND status = 'waiting'`, [memberId])).n;
  if (waiting >= 2) throw new ClubError('gatherings_waiting');
  const r = one(await db.query(
    `INSERT INTO gatherings (member_id, title, venue, city, state, starts_at, details, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [memberId, g.title, g.venue, g.city, g.state, g.starts, g.details, now]));
  return { id: num(r.id), status: 'waiting' };
}
export async function gatherings(db, memberId = null, now = new Date()) {
  const rows = await db.query(
    `SELECT g.id, g.title, g.venue, g.city, g.state, g.starts_at, g.details, ${name()} AS host, g.member_id,
            (SELECT count(*) FROM gathering_rsvps r WHERE r.gathering_id = g.id)::int AS going,
            ($2::bigint IS NOT NULL AND EXISTS (SELECT 1 FROM gathering_rsvps r WHERE r.gathering_id = g.id AND r.member_id = $2)) AS mine,
            (SELECT count(*) FROM photos ph WHERE ph.gathering_id = g.id AND ph.status = 'approved')::int AS photos
     FROM gatherings g JOIN members m ON m.id = g.member_id
     WHERE g.status = 'shown' AND g.starts_at > $1::timestamptz - interval '60 days' ORDER BY (g.starts_at < $1) , abs(extract(epoch FROM g.starts_at - $1)) LIMIT 60`, [now, memberId]);
  return rows.map((r) => ({
    id: num(r.id), title: r.title, venue: r.venue, city: r.city, state: String(r.state).trim(), startsAt: new Date(r.starts_at).toISOString(),
    details: r.details, host: r.host, going: r.going, rsvp: r.mine, past: new Date(r.starts_at) < now, photos: r.photos, isHost: memberId != null && num(r.member_id) === memberId,
  }));
}
export async function rsvp(db, memberId, gatheringId, on = true, now = new Date()) {
  const g = one(await db.query(`SELECT starts_at FROM gatherings WHERE id = $1 AND status = 'shown'`, [gatheringId]));
  if (!g) throw new ClubError('not_found', 404);
  if (new Date(g.starts_at) < now) throw new ClubError('gathering_past');
  if (on) await db.query(`INSERT INTO gathering_rsvps (gathering_id, member_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [gatheringId, memberId]);
  else await db.query(`DELETE FROM gathering_rsvps WHERE gathering_id = $1 AND member_id = $2`, [gatheringId, memberId]);
  return { rsvp: !!on };
}
/** After a gathering, the host and members who said they'd come can add photos (held for staff). */
export async function addGatheringPhoto(db, memberId, gatheringId, body = {}, now = new Date()) {
  const g = one(await db.query(
    `SELECT g.starts_at, g.member_id, EXISTS (SELECT 1 FROM gathering_rsvps r WHERE r.gathering_id = g.id AND r.member_id = $2) AS went
     FROM gatherings g WHERE g.id = $1 AND g.status = 'shown'`, [gatheringId, memberId]));
  if (!g) throw new ClubError('not_found', 404);
  if (!(num(g.member_id) === memberId || g.went)) throw new ClubError('not_yours', 403);
  if (new Date(g.starts_at) > now) throw new ClubError('gathering_not_yet');
  return db.tx(async (t) => ({ photoId: await addPhoto(t, memberId, 'gathering', body, now, { gatheringId }), status: 'pending' }));
}
export async function gatheringQueue(db) {
  const rows = await db.query(`SELECT g.*, ${name()} AS host FROM gatherings g JOIN members m ON m.id = g.member_id WHERE g.status = 'waiting' ORDER BY g.created_at LIMIT 50`);
  return rows.map((r) => ({ id: num(r.id), title: r.title, venue: r.venue, city: r.city, state: String(r.state).trim(), startsAt: new Date(r.starts_at).toISOString(), details: r.details, host: r.host }));
}
export async function decideGathering(db, staffId, id, status, note) {
  if (!['shown', 'not_shown', 'canceled'].includes(status)) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const r = one(await t.query(`UPDATE gatherings SET status = $2, decided_by = $3 WHERE id = $1 RETURNING member_id`, [id, status, staffId]));
    if (!r) throw new ClubError('not_found', 404);
    await log(t, staffId, `gathering_${status}`, num(r.member_id), `gathering ${id}`, String(note || '').trim() || status);
    return { status };
  });
}

// ---------- Home: the stats band, members here now, On this day ----------

/** The figures on Home under "The power of our community": staff set them until the import makes them live. */
export async function homeStats(db, now = new Date()) {
  const rows = await db.query(`SELECT name, value FROM site_settings WHERE name = ANY($1::text[])`, [HOME_STATS.map((s) => `stat_${s.id}`)]);
  const set = Object.fromEntries(rows.map((r) => [r.name.slice(5), r.value]));
  const [live] = await db.query(
    `SELECT (SELECT count(*) FROM requests WHERE status IN ${DONE})::int AS swapped,
            (SELECT count(*) FROM members WHERE last_seen_at > $1)::int AS here_now`, [new Date(now - LIFE.hereNowMinutes * 6e4)]);
  return {
    stats: HOME_STATS.map((s) => ({ id: s.id, value: set[s.id] ?? s.value, label: s.label, says: s.says })),
    swapped: live.swapped, hereNow: live.here_now,
  };
}
export async function setHomeStat(db, staffId, id, value, note) {
  if (!HOME_STATS.some((s) => s.id === id)) throw new ClubError('bad_request');
  const v = cleanText(value, 20);
  const n = needNote(note);
  await db.tx(async (t) => {
    await t.query(`INSERT INTO site_settings (name, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
                   ON CONFLICT (name) DO UPDATE SET value = $2, updated_by = $3, updated_at = now()`, [`stat_${id}`, v || null, staffId]);
    await log(t, staffId, 'home_stat', null, id, `${v || '(default)'}: ${n}`);
  });
  return homeStats(db);
}
/** Touch "last seen" at most every few minutes, for members here now. */
export async function touchSeen(db, memberId, now = new Date()) {
  await db.query(`UPDATE members SET last_seen_at = $2 WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < $3)`,
    [memberId, now, new Date(now - LIFE.seenEveryMinutes * 6e4)]);
}
/** On this day in the club, in earlier years: books that arrived on this date. */
export async function onThisDay(db, now = new Date()) {
  const rows = await db.query(
    `SELECT extract(year FROM r.closed_at)::int AS y, count(*)::int AS n,
            (array_agg(w.title ORDER BY r.closed_at))[1] AS title
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.status IN ${DONE} AND extract(month FROM r.closed_at) = $1 AND extract(day FROM r.closed_at) = $2 AND extract(year FROM r.closed_at) < $3
     GROUP BY 1 ORDER BY 1 DESC LIMIT 3`, [now.getUTCMonth() + 1, now.getUTCDate(), now.getUTCFullYear()]);
  return rows.map((r) => ({ year: r.y, books: r.n, title: r.title }));
}

// ---------- Members like you ----------

/**
 * Members who loved (4-5 stars) or disliked (1-2) the same books as you, by how many they share.
 * Only members who show their member page. Needs at least 2 books in common.
 */
export async function membersLikeYou(db, memberId, limit = 6) {
  const rows = await db.query(
    `SELECT o.member_id, ${name()} AS nickname, count(*)::int AS shared,
            (array_agg(w.title ORDER BY o.created_at DESC))[1:3] AS titles
     FROM reviews mine JOIN reviews o ON o.work_id = mine.work_id AND o.member_id <> mine.member_id
       JOIN members m ON m.id = o.member_id JOIN works w ON w.id = o.work_id
     WHERE mine.member_id = $1 AND NOT mine.hidden AND NOT o.hidden AND m.status = 'active' AND m.profile_public AND m.nickname IS NOT NULL
       AND ((mine.rating >= 4 AND o.rating >= 4) OR (mine.rating <= 2 AND o.rating <= 2))
     GROUP BY o.member_id, m.nickname, m.first_name HAVING count(*) >= 2
     ORDER BY shared DESC, o.member_id LIMIT $2`, [memberId, Math.min(Number(limit) || 6, 20)]);
  const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.replace(/^\{|\}$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')) : []);
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM reviews WHERE member_id = $1 AND NOT hidden`, [memberId]);
  return { reviews: n, members: rows.map((r) => ({ nickname: r.nickname, shared: r.shared, titles: arr(r.titles) })) };
}

// ---------- Haul of the Week ----------

/** Staff's pick for this week, or else the newest haul shown this week. */
export async function haulOfWeek(db, now = new Date()) {
  const { weekStart } = await import('../lib/rewards.js');
  const period = weekStart(now);
  const chosen = one(await db.query(`SELECT haul_id, note FROM spotlights WHERE kind = 'haul_week' AND period = $1 AND haul_id IS NOT NULL`, [period]));
  const list = await hauls(db, 30);
  const pick = chosen ? list.find((x) => x.id === num(chosen.haul_id)) : list.find((x) => x.on >= period);
  return pick ? { ...pick, note: chosen?.note || null, chosen: !!chosen } : null;
}
export async function chooseHaulOfWeek(db, staffId, haulId, note, now = new Date()) {
  const { weekStart } = await import('../lib/rewards.js');
  const n = needNote(note);
  const h = one(await db.query(`SELECT member_id FROM hauls WHERE id = $1 AND EXISTS (SELECT 1 FROM photos ph WHERE ph.haul_id = hauls.id AND ph.status = 'approved')`, [haulId]));
  if (!h) throw new ClubError('not_found', 404);
  return db.tx(async (t) => {
    await t.query(`INSERT INTO spotlights (kind, period, member_id, haul_id, note, chosen_by) VALUES ('haul_week', $1, $2, $3, $4, $5)
                   ON CONFLICT (kind, period) DO UPDATE SET member_id = $2, haul_id = $3, note = $4, chosen_by = $5`, [weekStart(now), num(h.member_id), haulId, n.slice(0, 300), staffId]);
    await log(t, staffId, 'haul_week', num(h.member_id), `haul ${haulId}`, n);
    return { chosen: true };
  });
}

// ---------- Swap photos and Happy Swaps (Austin, Dec 16) ----------

const SWAP_PHOTOS_EACH = 3;
const MAILED_OR_DONE = `('mailed', 'received', 'received_with_problem')`;

/** The two members on a swap, the book, and who this member is on it. */
async function swapFor(db, memberId, requestId) {
  const r = one(await db.query(
    `SELECT r.id, r.status, r.requester_id, r.sender_id, w.title, w.author, pc.isbn, ${name('s')} AS sender, ${name('q')} AS requester
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
       JOIN members s ON s.id = r.sender_id JOIN members q ON q.id = r.requester_id WHERE r.id = $1`, [requestId]));
  if (!r) throw new ClubError('not_found', 404);
  const role = num(r.requester_id) === memberId ? 'reader' : num(r.sender_id) === memberId ? 'sender' : null;
  if (!role) throw new ClubError('not_found', 404);
  return { ...r, role };
}

/** "It arrived!" (the reader, once it's marked received) or "dropping it off" (the sender, once mailed). */
export async function addSwapPhoto(db, memberId, requestId, body = {}, now = new Date()) {
  const r = await swapFor(db, memberId, requestId);
  const kind = r.role === 'reader' ? 'arrived' : 'dropoff';
  if (kind === 'arrived' && !['received', 'received_with_problem'].includes(r.status)) throw new ClubError('not_arrived_yet');
  if (kind === 'dropoff' && !['mailed', 'received', 'received_with_problem'].includes(r.status)) throw new ClubError('swap_not_mailed');
  return db.tx(async (t) => {
    const n = one(await t.query(`SELECT count(*)::int AS n FROM photos WHERE request_id = $1 AND member_id = $2 AND status <> 'removed'`, [requestId, memberId])).n;
    if (n >= SWAP_PHOTOS_EACH) throw new ClubError('too_many_photos');
    return { photoId: await addPhoto(t, memberId, kind, body, now, { requestId, share: body.share === true }), status: 'pending', kind };
  });
}

/** Photos on one swap: approved ones for both members, plus your own waiting ones. */
export async function swapPhotos(db, memberId, requestId) {
  const r = await swapFor(db, memberId, requestId);
  const rows = await db.query(
    `SELECT id, purpose, alt, caption, status, member_id FROM photos WHERE request_id = $1 AND (status = 'approved' OR (status = 'pending' AND member_id = $2)) ORDER BY id`,
    [requestId, memberId]);
  const canAdd = r.role === 'reader' ? ['received', 'received_with_problem'].includes(r.status) : ['mailed', 'received', 'received_with_problem'].includes(r.status);
  return {
    requestId, role: r.role, title: r.title, author: r.author, isbn: r.isbn, status: r.status, other: r.role === 'reader' ? r.sender : r.requester, canAdd,
    photos: rows.map((p) => ({ id: num(p.id), kind: p.purpose, alt: p.alt, caption: p.caption, status: p.status, mine: num(p.member_id) === memberId })),
  };
}

/** Happy Swaps: approved swap photos the member chose to share, when neither member left the map. */
export async function happySwaps(db, limit = 24) {
  const rows = await db.query(
    `SELECT ph.id, ph.purpose, ph.alt, ph.caption, ph.reviewed_at, w.title, pc.isbn, ${name()} AS by,
            trim(pc.home_state) AS from_state, trim(r.ship_state) AS to_state
     FROM photos ph JOIN requests r ON r.id = ph.request_id JOIN members m ON m.id = ph.member_id
       JOIN members s ON s.id = r.sender_id JOIN members q ON q.id = r.requester_id
       JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE ph.status = 'approved' AND ph.share_feed AND ph.purpose IN ('arrived', 'dropoff') AND NOT s.swap_map_hidden AND NOT q.swap_map_hidden
     ORDER BY ph.id DESC LIMIT $1`, [Math.min(Number(limit) || 24, 60)]);
  return rows.map((r) => ({ id: num(r.id), kind: r.purpose, alt: r.alt, caption: r.caption, title: r.title, isbn: r.isbn, by: r.by,
    from: r.from_state || null, to: r.to_state || null, on: day(r.reviewed_at) }));
}

/**
 * The Live Swap Map: books mailed and books that arrived across the club, by state only.
 * Shown a few hours late and in blocks of time, never exact times, so nobody can be followed.
 * Members who left the map are left out, on both ends.
 */
export async function liveSwapMap(db, now = new Date(), hours = 24) {
  const h = Math.min(Math.max(Number(hours) || 24, 6), 168);
  const until = new Date(Math.floor((now.getTime() - LIFE.swapMapDelayHours * 36e5) / 36e5) * 36e5); // whole hours, a few hours back
  const since = new Date(until.getTime() - h * 36e5);
  const rows = await db.query(
    `SELECT kind, from_state, to_state, count(*)::int AS n FROM (
       SELECT 'mailed' AS kind, trim(pc.home_state) AS from_state, trim(r.ship_state) AS to_state, r.sender_id, r.requester_id
         FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.mailed_at >= $1 AND r.mailed_at < $2
       UNION ALL
       SELECT 'arrived', trim(pc.home_state), trim(r.ship_state), r.sender_id, r.requester_id
         FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id WHERE r.status IN ${DONE} AND r.closed_at >= $1 AND r.closed_at < $2
     ) x JOIN members s ON s.id = x.sender_id JOIN members q ON q.id = x.requester_id
     WHERE NOT s.swap_map_hidden AND NOT q.swap_map_hidden AND from_state IS NOT NULL AND to_state IS NOT NULL
     GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 400`, [since, until]);
  const flows = rows.map((r) => ({ kind: r.kind, from: r.from_state, to: r.to_state, books: r.n }));
  return { hours: h, until: until.toISOString(), mailed: flows.filter((f) => f.kind === 'mailed').reduce((a, f) => a + f.books, 0),
    arrived: flows.filter((f) => f.kind === 'arrived').reduce((a, f) => a + f.books, 0), flows };
}
/**
 * Active members by region, for the Live Swap Map page. Active = signed in within LIFE.activeMemberDays (a guess,
 * docs/questions.md). Counts come from the member's home state only; nothing else about a member is read. Swaps this
 * month count books received, by the receiver's region, up to the same delayed hour as the swap map, leaving out
 * members who left the map. Members with no state on file are left out.
 * Regions under MIN_SHOWN come back without a number (see regionSummary).
 */
export async function activeMemberRegions(db, now = new Date(), opts = {}) {
  const since = new Date(now.getTime() - LIFE.activeMemberDays * 864e5);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const until = new Date(Math.floor((now.getTime() - LIFE.swapMapDelayHours * 36e5) / 36e5) * 36e5); // same delay as the swap map
  const members = await db.query(
    `SELECT trim(a.state) AS state, count(*)::int AS n FROM members m LEFT JOIN member_addresses a ON a.member_id = m.id
      WHERE m.status = 'active' AND m.last_seen_at >= $1 AND a.state IS NOT NULL GROUP BY 1`, [since]);
  const done = await db.query(
    `SELECT trim(a.state) AS state, count(*)::int AS n FROM requests r JOIN members q ON q.id = r.requester_id
       JOIN members s ON s.id = r.sender_id LEFT JOIN member_addresses a ON a.member_id = r.requester_id
      WHERE r.status IN ${DONE} AND r.closed_at >= $1 AND r.closed_at < $2 AND a.state IS NOT NULL AND NOT q.swap_map_hidden AND NOT s.swap_map_hidden GROUP BY 1`, [monthStart, until]);
  const add = (rows) => rows.reduce((o, r) => { const k = regionOf(r.state); o[k] = (o[k] || 0) + r.n; return o; }, {});
  return { ...regionSummary(add(members), add(done), opts), month: monthStart.toISOString().slice(0, 7) };
}
export async function swapMapChoice(db, memberId) {
  return { shown: !one(await db.query(`SELECT swap_map_hidden FROM members WHERE id = $1`, [memberId]))?.swap_map_hidden };
}
export async function setSwapMapChoice(db, memberId, shown) {
  await db.query(`UPDATE members SET swap_map_hidden = $2 WHERE id = $1`, [memberId, !shown]);
  return { shown: !!shown };
}
