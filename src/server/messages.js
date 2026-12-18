// Personal messages between members, Requestor Conditions, the printable Wrapper, and forum edits and search.
import { ClubError, one, num } from './db.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const name = (p) => `coalesce(${p}.nickname, ${p}.first_name)`;
const PER_HOUR = 20;

// ---------- Personal messages ----------

/**
 * Send a message to another member, by nickname or by a swap you share (requestId).
 * Members can't find each other by email; nicknames are public on the forums.
 */
export async function sendMessage(db, fromId, body = {}, now = new Date()) {
  const subject = clean(body.subject, 150);
  const text = clean(body.body, 5000);
  if (!subject || !text) throw new ClubError('too_short');
  let toId = null;
  let requestId = null;
  if (body.requestId) {
    const r = one(await db.query(`SELECT id, requester_id, sender_id FROM requests WHERE id = $1`, [num(body.requestId)]));
    if (!r || (num(r.requester_id) !== fromId && num(r.sender_id) !== fromId)) throw new ClubError('not_yours', 403);
    toId = num(r.requester_id) === fromId ? num(r.sender_id) : num(r.requester_id);
    requestId = num(r.id);
  } else if (body.replyTo) {
    const m = one(await db.query(`SELECT from_id, to_id, request_id FROM messages WHERE id = $1`, [num(body.replyTo)]));
    if (!m || (num(m.to_id) !== fromId && num(m.from_id) !== fromId)) throw new ClubError('not_found', 404);
    toId = num(m.to_id) === fromId ? num(m.from_id) : num(m.to_id);
    requestId = num(m.request_id);
  } else {
    const nick = clean(body.to, 30);
    // An exact nickname, or else a first name or nickname start that matches only one member.
    let m = nick && one(await db.query(`SELECT id FROM members WHERE lower(nickname) = lower($1) AND status = 'active'`, [nick]));
    if (!m && nick.length >= 2) {
      const near = await db.query(`SELECT id FROM members WHERE status = 'active' AND id <> $2 AND lower(nickname) LIKE lower($1) || '%' LIMIT 2`, [nick.replace(/[\\%_]/g, ''), fromId]);
      if (near.length === 1) m = near[0];
      else if (near.length > 1) throw new ClubError('which_member', 409);
    }
    if (!m) throw new ClubError('no_such_member', 404);
    toId = num(m.id);
  }
  if (toId === fromId) throw new ClubError('not_yourself');
  const recent = one(await db.query(`SELECT count(*)::int AS n FROM messages WHERE from_id = $1 AND created_at > $2`, [fromId, new Date(now.getTime() - 3600e3)])).n;
  if (recent >= PER_HOUR) throw new ClubError('too_many_messages', 429);
  const ok = one(await db.query(`SELECT 1 FROM members WHERE id = $1 AND status = 'active'`, [fromId]));
  if (!ok) throw new ClubError('not_a_member', 403);
  const row = one(await db.query(
    `INSERT INTO messages (from_id, to_id, request_id, subject, body, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [fromId, toId, requestId, subject, text, now]));
  // A personal message about a request reaches the sender at once, skipping the hour's wait (Liese, Dec 17).
  if (requestId) await db.query(`UPDATE requests SET sender_sees_at = $2 WHERE (id = coalesce((SELECT bundle_id FROM requests WHERE id = $1), $1) OR bundle_id = coalesce((SELECT bundle_id FROM requests WHERE id = $1), $1)) AND sender_id = $3 AND sender_sees_at > $2`, [requestId, now, toId]);
  await db.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'new_message', $2)`, [toId, JSON.stringify({ messageId: num(row.id) })]);
  return { messageId: num(row.id) };
}

export async function mailbox(db, memberId) {
  const rows = await db.query(
    `SELECT x.id, x.subject, x.body, x.created_at, x.read_at, x.request_id, x.from_id, x.to_id,
            ${name('f')} AS from_name, ${name('t')} AS to_name, w.title AS book
     FROM messages x JOIN members f ON f.id = x.from_id JOIN members t ON t.id = x.to_id
     LEFT JOIN requests r ON r.id = x.request_id LEFT JOIN posted_copies pc ON pc.id = r.copy_id
     LEFT JOIN editions e ON e.isbn = pc.isbn LEFT JOIN works w ON w.id = e.work_id
     WHERE NOT x.hidden AND ((x.to_id = $1 AND NOT x.deleted_by_recipient) OR (x.from_id = $1 AND NOT x.deleted_by_sender))
     ORDER BY x.created_at DESC, x.id DESC LIMIT 200`, [memberId]);
  const shape = (r) => ({ id: num(r.id), subject: r.subject, body: r.body, at: iso(r.created_at), read: !!r.read_at, from: r.from_name, to: r.to_name, book: r.book, requestId: num(r.request_id) });
  return {
    inbox: rows.filter((r) => num(r.to_id) === memberId).map(shape),
    sent: rows.filter((r) => num(r.from_id) === memberId).map(shape),
  };
}

export async function markRead(db, memberId, id, now = new Date()) {
  await db.query(`UPDATE messages SET read_at = coalesce(read_at, $3) WHERE id = $1 AND to_id = $2`, [id, memberId, now]);
  return { ok: true };
}

export async function deleteMessage(db, memberId, id) {
  const r = await db.query(
    `UPDATE messages SET deleted_by_recipient = deleted_by_recipient OR to_id = $2, deleted_by_sender = deleted_by_sender OR from_id = $2
     WHERE id = $1 AND (to_id = $2 OR from_id = $2) RETURNING id`, [id, memberId]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { removed: true };
}

/** Report a message to the team: it becomes a question on the Staff Desk, quoting the message. */
export async function reportMessage(db, memberId, id, now = new Date()) {
  const m = one(await db.query(`SELECT x.id, x.subject, x.body, ${name('f')} AS from_name FROM messages x JOIN members f ON f.id = x.from_id WHERE x.id = $1 AND x.to_id = $2`, [id, memberId]));
  if (!m) throw new ClubError('not_found', 404);
  await db.query(`INSERT INTO support_tickets (member_id, subject, body, created_at) VALUES ($1, $2, $3, $4)`,
    [memberId, `Reported message #${id} from ${m.from_name}`.slice(0, 150), `Subject: ${m.subject}\n\n${m.body}`.slice(0, 5000), now]);
  return { reported: true };
}

export async function unreadCount(db, memberId) {
  return one(await db.query(`SELECT count(*)::int AS n FROM messages WHERE to_id = $1 AND read_at IS NULL AND NOT deleted_by_recipient AND NOT hidden`, [memberId])).n;
}

// ---------- Requestor Conditions ----------

export async function conditions(db, memberId) {
  const m = one(await db.query(`SELECT home_smoke_free, home_pet_free, want_smoke_free, want_pet_free, condition_note, forum_signature FROM members WHERE id = $1`, [memberId]));
  return { homeSmokeFree: m.home_smoke_free, homePetFree: m.home_pet_free, wantSmokeFree: m.want_smoke_free, wantPetFree: m.want_pet_free, note: m.condition_note, signature: m.forum_signature };
}

/** Requestor Conditions notes state a condition, short and clear. They must not ask the sender to get in
 *  touch or talk it over, and carry no contact details (Liese, Dec 17). */
export function conditionNoteProblem(note) {
  const t = String(note || '');
  if (/[^\s@]+@[^\s@]+/.test(t) || /https?:|www\.|\.(com|net|org)\b/i.test(t) || /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/.test(t) || /(?<!\d)1?[2-9]\d{2}[2-9]\d{6}(?!\d)/.test(t)) return 'note_no_contact';
  if (/\b(contact|e-?mail|text|call|message|pm|dm|reach|talk|discuss|chat|write)\s+(me|us)\b|\b(pm|dm|email|e-mail) (me|first)\b|\bsend me a message\b|\bget in touch\b|\blet me know\b|\bask me\b|\bwe can (talk|discuss)\b/i.test(t)) return 'note_no_discussion';
  return null;
}

export async function setConditions(db, memberId, body = {}) {
  const bad = conditionNoteProblem(body.note);
  if (bad) throw new ClubError(bad);
  const tri = (v) => (v === true || v === false ? v : null);
  await db.query(
    `UPDATE members SET home_smoke_free = $2, home_pet_free = $3, want_smoke_free = $4, want_pet_free = $5, condition_note = $6, forum_signature = $7 WHERE id = $1`,
    [memberId, tri(body.homeSmokeFree), tri(body.homePetFree), !!body.wantSmokeFree, !!body.wantPetFree, clean(body.note, 300) || null, clean(body.signature, 200) || null]);
  return { ok: true };
}

/** Words for a member's home and wishes, for the other side of a swap. */
export function describeHome(m) {
  const home = [];
  if (m.home_smoke_free === true) home.push('smoke-free home');
  if (m.home_smoke_free === false) home.push('a smoker in the home');
  if (m.home_pet_free === true) home.push('pet-free home');
  if (m.home_pet_free === false) home.push('pets in the home');
  const wants = [];
  if (m.want_smoke_free) wants.push('smoke-free homes');
  if (m.want_pet_free) wants.push('pet-free homes');
  return { home, wants, note: m.condition_note || null };
}

// ---------- Printable Wrapper ----------

/** The address sheet for a book the sender has said yes to. Only the sender can print it. */
export async function wrapper(db, memberId, requestId, now = new Date()) {
  const r = one(await db.query(
    `SELECT r.id, r.status, r.sender_id, r.mail_by, r.sender_sees_at, w.title, w.author, e.format,
            rq.first_name || ' ' || rq.last_name AS to_name, ra.line1 AS to1, ra.line2 AS to2, ra.city AS tocity, ra.state AS tostate, ra.zip AS tozip, ra.military,
            sd.first_name || ' ' || sd.last_name AS from_name, sa.line1 AS f1, sa.line2 AS f2, sa.city AS fcity, sa.state AS fstate, sa.zip AS fzip
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     JOIN members rq ON rq.id = r.requester_id JOIN members sd ON sd.id = r.sender_id
     LEFT JOIN member_addresses ra ON ra.member_id = r.requester_id LEFT JOIN member_addresses sa ON sa.member_id = r.sender_id
     WHERE r.id = $1`, [requestId]));
  if (!r || num(r.sender_id) !== memberId) throw new ClubError('not_found', 404);
  if (r.status === 'requested' && r.sender_sees_at && new Date(r.sender_sees_at) > now) throw new ClubError('not_found', 404); // not visible to the sender yet
  if (!['accepted', 'mailed'].includes(r.status)) throw new ClubError('bad_status', 409);
  if (!r.to1) throw new ClubError('no_address', 409);
  const seen = one(await db.query(`UPDATE requests SET address_viewed_at = coalesce(address_viewed_at, $2) WHERE id = $1 AND status IN ('accepted', 'mailed') RETURNING id`, [requestId, now]));
  if (!seen) throw new ClubError('bad_status', 409); // printing the sheet counts: the requester can no longer cancel
  return {
    requestId: num(r.id), title: r.title, author: r.author, format: r.format, mailBy: r.mail_by ? String(r.mail_by instanceof Date ? r.mail_by.toISOString() : r.mail_by).slice(0, 10) : null,
    to: { name: r.to_name, line1: r.to1, line2: r.to2, city: r.tocity, state: r.tostate, zip: r.tozip, military: r.military },
    from: r.f1 ? { name: r.from_name, line1: r.f1, line2: r.f2, city: r.fcity, state: r.fstate, zip: r.fzip } : null,
  };
}

// ---------- Forum edits and search ----------

export async function editPost(db, memberId, postId, body, now = new Date()) {
  const b = clean(body, 5000);
  if (!b) throw new ClubError('too_short');
  const r = await db.query(`UPDATE forum_posts SET body = $3, edited_at = $4 WHERE id = $1 AND member_id = $2 AND NOT hidden RETURNING id`, [postId, memberId, b, now]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { ok: true };
}

export async function removeOwnPost(db, memberId, postId) {
  const r = await db.query(`UPDATE forum_posts SET hidden = true, removed_by_author = true WHERE id = $1 AND member_id = $2 AND NOT hidden RETURNING id`, [postId, memberId]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { removed: true };
}

export async function searchForums(db, q, signedIn = false) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  if (!words.length) return [];
  const params = [];
  const cond = words.map((w) => { params.push(`%${w.replace(/[\\%_]/g, (c) => '\\' + c)}%`); return `(lower(p.body) LIKE $${params.length} OR lower(t.title) LIKE $${params.length})`; }).join(' AND ');
  const rows = await db.query(
    `SELECT DISTINCT ON (t.id) t.id, t.title, f.name AS forum, p.body, p.created_at, ${name('m')} AS by
     FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id JOIN forums f ON f.id = t.forum_id JOIN members m ON m.id = p.member_id
     WHERE NOT p.hidden AND NOT t.hidden AND (${signedIn ? 'true' : 'NOT f.members_only'}) AND ${cond}
     ORDER BY t.id, p.created_at DESC LIMIT 30`, params);
  return rows.map((r) => ({ topicId: num(r.id), title: r.title, forum: r.forum, snippet: r.body.slice(0, 200), by: r.by, at: iso(r.created_at) }));
}

/** Nicknames that start with what the member typed, for the To box. Needs 2 letters; at most 8. */
export async function lookupNicknames(db, memberId, q) {
  const t = clean(q, 30).replace(/[\\%_]/g, '');
  if (t.length < 2) return [];
  const rows = await db.query(`SELECT nickname FROM members WHERE status = 'active' AND id <> $2 AND nickname IS NOT NULL AND lower(nickname) LIKE lower($1) || '%' ORDER BY nickname LIMIT 8`, [t, memberId]);
  return rows.map((r) => r.nickname);
}
