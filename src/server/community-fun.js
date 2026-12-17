// Welcome back for imported members, emoji reactions, and photos in forum posts.
// Rules and limits: src/lib/community-fun.js. See docs/features/community-fun.md.
import { ClubError, one, num } from './db.js';
import { REACTION_IDS, REACTIONS, PHOTOS, WELCOME_BACK, welcomeBackUntil } from '../lib/community-fun.js';
import { membershipOf, balances } from './club.js';

// ---------- Welcome back ----------

/**
 * Called each time a member signs in. The first time a member imported from the old site (legacy_id)
 * signs in, it marks them welcomed back (the Welcome Back Stamp) and, if the import shows a current
 * paid membership, adds WELCOME_BACK.credits Book Credit(s). Once per account, enforced by the ledger.
 * Returns null for anyone else or any later sign-in.
 */
export async function welcomeBack(db, memberId, now = new Date()) {
  const first = one(await db.query(
    `UPDATE members SET welcomed_back_at = $2 WHERE id = $1 AND legacy_id IS NOT NULL AND welcomed_back_at IS NULL AND status = 'active' RETURNING id`,
    [memberId, now]));
  if (!first) return null;
  const level = await membershipOf(db, memberId, now);
  const until = (await welcomeBackWindow(db)).until;
  const open = !until || now.toISOString().slice(0, 10) <= until;
  let credits = 0;
  if (open && WELCOME_BACK.paidLevels.includes(level) && WELCOME_BACK.credits > 0) {
    const got = await db.query(
      `INSERT INTO ledger_entries (member_id, kind, amount, reason, created_at) VALUES ($1, 'credit', $2, 'welcome_back', $3)
       ON CONFLICT DO NOTHING RETURNING id`, [memberId, WELCOME_BACK.credits, now]);
    credits = got.length ? WELCOME_BACK.credits : 0;
  }
  return { welcomeBack: true, credits };
}

/** The Welcome Back credit's last day: the staff setting, or 90 days after launch. */
export async function welcomeBackWindow(db) {
  const [set] = await db.query(`SELECT value, updated_at FROM site_settings WHERE name = 'welcome_back_until'`);
  const [launch] = await db.query(`SELECT set_at FROM site_flags WHERE name = 'sample_removed'`);
  return { until: welcomeBackUntil({ setting: set?.value, launchedAt: launch?.set_at }), setByStaff: !!set?.value, launchedAt: launch ? new Date(launch.set_at).toISOString().slice(0, 10) : null };
}

/** Staff set (or clear, with an empty date) the Welcome Back credit's last day. Logged. */
export async function setWelcomeBackUntil(db, staffId, date, note) {
  const d = String(date || '').trim();
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new ClubError('bad_date');
  const n = String(note || '').trim();
  if (n.length < 3) throw new ClubError('note_needed');
  await db.tx(async (t) => {
    await t.query(`INSERT INTO site_settings (name, value, updated_by, updated_at) VALUES ('welcome_back_until', $1, $2, now())
                   ON CONFLICT (name) DO UPDATE SET value = $1, updated_by = $2, updated_at = now()`, [d || null, staffId]);
    await t.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, 'welcome_back_until', $2, $3)`, [staffId, d || 'cleared', n]);
  });
  return welcomeBackWindow(db);
}

/** What a returning member sees on the Welcome Back page: what came over from the old site. */
export async function welcomeBackSummary(db, memberId, now = new Date()) {
  const m = one(await db.query(
    `SELECT m.legacy_id, m.welcomed_back_at, m.joined_on, m.nickname, m.first_name,
            (SELECT count(*)::int FROM posted_copies pc WHERE pc.member_id = m.id AND pc.removed_at IS NULL) AS shelf,
            (SELECT count(*)::int FROM wishes w WHERE w.member_id = m.id) AS wishes,
            (SELECT amount FROM ledger_entries l WHERE l.member_id = m.id AND l.reason = 'welcome_back' LIMIT 1) AS thanks
     FROM members m WHERE m.id = $1`, [memberId]));
  if (!m || m.legacy_id == null) return { imported: false };
  return {
    imported: true,
    name: m.nickname || m.first_name,
    since: m.joined_on ? new Date(m.joined_on).getUTCFullYear() : null,
    level: await membershipOf(db, memberId, now),
    balances: await balances(db, memberId),
    bookshelf: m.shelf,
    wishes: m.wishes,
    thankYouCredits: num(m.thanks) || 0,
  };
}

// ---------- Reactions ----------

const TARGET = {
  post: `SELECT p.member_id FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id WHERE p.id = $1 AND NOT p.hidden AND NOT t.hidden`,
  review: `SELECT member_id FROM reviews WHERE id = $1 AND NOT hidden`,
};

/** Add or take back one emoji reaction. Any signed-in member, on anyone else's post or review. */
export async function react(db, memberId, kind, targetId, emoji, on = true, now = new Date()) {
  if (!TARGET[kind] || !REACTION_IDS.has(emoji)) throw new ClubError('bad_request');
  const target = one(await db.query(TARGET[kind], [targetId]));
  if (!target) throw new ClubError('not_found', 404);
  if (num(target.member_id) === memberId) throw new ClubError(kind === 'post' ? 'own_post' : 'own_review');
  if (on) {
    await db.query(`INSERT INTO reactions (kind, target_id, member_id, emoji, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [kind, targetId, memberId, emoji, now]);
  } else {
    await db.query(`DELETE FROM reactions WHERE kind = $1 AND target_id = $2 AND member_id = $3 AND emoji = $4`, [kind, targetId, memberId, emoji]);
  }
  return (await reactionsFor(db, kind, [targetId], memberId))[targetId] || { counts: {}, mine: [] };
}

/** Reactions for many posts or reviews: { [id]: { counts: { like: 2 }, mine: ['like'] } }. */
export async function reactionsFor(db, kind, ids, viewerId = null) {
  const list = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!list.length) return {};
  const rows = await db.query(
    `SELECT target_id, emoji, count(*)::int AS n, bool_or(member_id = $3) AS mine FROM reactions
     WHERE kind = $1 AND target_id = ANY($2::bigint[]) GROUP BY target_id, emoji`, [kind, list, viewerId ?? 0]);
  const out = {};
  for (const r of rows) {
    const t = (out[num(r.target_id)] ||= { counts: {}, mine: [] });
    t.counts[r.emoji] = r.n;
    if (r.mine) t.mine.push(r.emoji);
  }
  return out;
}

export { REACTIONS };

// ---------- Photos ----------

const MAGIC = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['image/webp', (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50],
];

/** Check an uploaded picture: base64 (optionally a data: URL), a real JPEG, PNG or WebP, small enough. */
export function readPhoto(data) {
  const raw = String(data || '').replace(/^data:image\/[a-z]+;base64,/, '');
  if (!raw || raw.length > Math.ceil(PHOTOS.maxBytes / 3) * 4 + 4 || !/^[A-Za-z0-9+/]+=*$/.test(raw)) throw new ClubError('bad_photo');
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  if (bytes.length > PHOTOS.maxBytes || bytes.length < 12) throw new ClubError('bad_photo');
  const type = MAGIC.find(([, ok]) => ok(bytes));
  if (!type) throw new ClubError('bad_photo');
  const clean = stripMetadata(type[0], bytes);
  if (!clean) throw new ClubError('bad_photo');
  return { mime: type[0], bytes: clean };
}

/**
 * Take out everything but the picture: location, camera, dates and comments (EXIF, XMP, IPTC, text).
 * Works on the file's own structure, so nothing is re-encoded. Returns null for a damaged file.
 */
export function stripMetadata(mime, b) {
  try {
    if (mime === 'image/jpeg') return stripJpeg(b);
    if (mime === 'image/png') return stripPng(b);
    if (mime === 'image/webp') return stripWebp(b);
  } catch { /* fall through */ }
  return null;
}

const join = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

// JPEG: keep APP0 (JFIF) and APP14 (Adobe colour), drop APP1-APP13, APP15 and comments; copy the rest.
function stripJpeg(b) {
  const parts = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }                     // fill byte
    if (marker === 0xda) { parts.push(b.subarray(i)); return join(parts); } // start of scan: the image data
    if (marker === 0xd9) { parts.push(b.subarray(i, i + 2)); return join(parts); }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { parts.push(b.subarray(i, i + 2)); i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    const drop = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!drop) parts.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

// PNG: keep only the chunks that draw the picture.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs']);
function stripPng(b) {
  const parts = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (PNG_KEEP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return join(parts);
  }
  return null;
}

// WebP: drop the EXIF and XMP chunks, clear their flags in VP8X, and fix the RIFF size.
function stripWebp(b) {
  const parts = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > b.length) return null;
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = b.slice(i, Math.min(end, b.length));
      if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04);   // no EXIF, no XMP
      parts.push(chunk);
    }
    i = end;
  }
  const body = join(parts);
  const head = b.slice(0, 12);
  const size = body.length + 4;
  head[4] = size & 255; head[5] = (size >> 8) & 255; head[6] = (size >> 16) & 255; head[7] = (size >> 24) & 255;
  return join([head, body]);
}

/** Add a photo to your own forum post. It waits for the team before others see it. */
export async function addPostPhoto(db, memberId, postId, body = {}, now = new Date()) {
  const p = one(await db.query(`SELECT member_id FROM forum_posts WHERE id = $1 AND NOT hidden`, [postId]));
  if (!p) throw new ClubError('not_found', 404);
  if (num(p.member_id) !== memberId) throw new ClubError('not_yours', 403);
  const { mime, bytes } = readPhoto(body.data);
  const alt = String(body.alt || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
  return db.tx(async (t) => {
    await t.query(`SELECT id FROM members WHERE id = $1 FOR UPDATE`, [memberId]);
    const onPost = one(await t.query(`SELECT count(*)::int AS n FROM photos WHERE post_id = $1 AND status <> 'removed'`, [postId])).n;
    if (onPost >= PHOTOS.perPost) throw new ClubError('too_many_photos');
    const today = one(await t.query(`SELECT count(*)::int AS n FROM photos WHERE member_id = $1 AND created_at > $2`, [memberId, new Date(now.getTime() - 864e5)])).n;
    if (today >= PHOTOS.perMemberPerDay) throw new ClubError('too_many_photos');
    const r = one(await t.query(
      `INSERT INTO photos (member_id, purpose, post_id, mime, bytes, alt, status, created_at) VALUES ($1, 'post', $2, $3, $4, $5, 'pending', $6) RETURNING id`,
      [memberId, postId, mime, bytes, alt, now]));
    return { photoId: num(r.id), status: 'pending' };
  });
}

/** The picture itself. Approved photos are public; a waiting one shows only to its owner and staff. */
export async function photoFile(db, photoId, viewer = null) {
  const r = one(await db.query(
    `SELECT ph.mime, ph.bytes, ph.status, ph.member_id, (p.id IS NOT NULL AND (p.hidden OR t.hidden)) AS post_hidden, coalesce(f.members_only, false) AS members_only
     FROM photos ph LEFT JOIN forum_posts p ON p.id = ph.post_id LEFT JOIN forum_topics t ON t.id = p.topic_id LEFT JOIN forums f ON f.id = t.forum_id WHERE ph.id = $1`, [photoId]));
  if (!r || r.status === 'removed' || (r.post_hidden && !viewer?.isStaff) || (r.members_only && !viewer)) throw new ClubError('not_found', 404);
  if (r.status !== 'approved' && !(viewer && (viewer.isStaff || viewer.id === num(r.member_id)))) throw new ClubError('not_found', 404);
  return { mime: r.mime, bytes: r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes), public: r.status === 'approved' && !r.members_only };
}

/** Photos for many posts, as the viewer may see them: { [postId]: [{ id, alt, status }] }. */
export async function photosForPosts(db, postIds, viewer = null) {
  if (!postIds.length) return {};
  const rows = await db.query(
    `SELECT id, post_id, alt, status, member_id FROM photos WHERE post_id = ANY($1::bigint[]) AND status <> 'removed'
       AND (status = 'approved' OR member_id = $2 OR $3) ORDER BY id`, [postIds, viewer?.id ?? 0, !!viewer?.isStaff]);
  const out = {};
  for (const r of rows) (out[num(r.post_id)] ||= []).push({ id: num(r.id), alt: r.alt, status: r.status });
  return out;
}

/** Staff: photos waiting for a look. */
export async function photoQueue(db) {
  const rows = await db.query(
    `SELECT ph.id, ph.post_id, ph.alt, ph.created_at, ph.purpose, ph.caption, ph.people_ok, coalesce(m.nickname, m.first_name) AS by, p.topic_id
     FROM photos ph JOIN members m ON m.id = ph.member_id LEFT JOIN forum_posts p ON p.id = ph.post_id
     WHERE ph.status = 'pending' ORDER BY ph.created_at LIMIT 50`);
  return rows.map((r) => ({ id: num(r.id), postId: num(r.post_id), topicId: num(r.topic_id), alt: r.alt, by: r.by, at: new Date(r.created_at).toISOString(),
    purpose: r.purpose, caption: r.caption, peopleOk: !!r.people_ok }));
}

/** Staff approve or remove a photo, logged with a reason. */
export async function reviewPhoto(db, staffId, photoId, decision, note, now = new Date()) {
  if (!['approved', 'removed'].includes(decision)) throw new ClubError('bad_request');
  const n = String(note || '').trim();
  if (decision === 'removed' && n.length < 3) throw new ClubError('note_needed');
  return db.tx(async (t) => {
    const r = one(await t.query(`UPDATE photos SET status = $2, reviewed_by = $3, reviewed_at = $4 WHERE id = $1 RETURNING member_id`, [photoId, decision, staffId, now]));
    if (!r) throw new ClubError('not_found', 404);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`,
      [staffId, decision === 'approved' ? 'approve_photo' : 'remove_photo', num(r.member_id), `photo ${photoId}`, n.length >= 3 ? n : 'Photo approved']);
    return { status: decision };
  });
}

/** Staff add a picture to this period's spotlight (Book or Member of the Week, etc.). Approved straight away. */
export async function spotlightPhoto(db, staffId, kind, period, body = {}, now = new Date()) {
  const s = one(await db.query(`SELECT id, member_id FROM spotlights WHERE kind = $1 AND period = $2`, [kind, period]));
  if (!s) throw new ClubError('choose_first');
  const { mime, bytes } = readPhoto(body.data);
  const alt = String(body.alt || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (alt.length < 3) throw new ClubError('alt_needed');
  return db.tx(async (t) => {
    const p = one(await t.query(
      `INSERT INTO photos (member_id, purpose, mime, bytes, alt, status, reviewed_by, reviewed_at, created_at)
       VALUES ($1, 'spotlight', $2, $3, $4, 'approved', $1, $5, $5) RETURNING id`, [staffId, mime, bytes, alt, now]));
    await t.query(`UPDATE spotlights SET photo_id = $2 WHERE id = $1`, [s.id, p.id]);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, 'spotlight_photo', $2, $3, $4)`,
      [staffId, s.member_id, `${kind} ${period}`, alt]);
    return { photoId: num(p.id) };
  });
}
