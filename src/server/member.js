// What a member sees and does on My Member Card, My Wish List and My Bookshelf.
import { sendReminders } from './account.js';
import { linkJourney, editionAlerts } from './editions.js';
import { describeHome } from './messages.js';
import { ClubError, one, num } from './db.js';
import { DEADLINES } from '../lib/rules.js';
import { offerCopy, placeInLine, workForIsbn } from './club.js';
import { lookupBook, toIsbn13 } from './metadata.js';
import { maybeGiveWelcomeCredits } from './rewards.js';

const name = (r, p) => r[`${p}_nick`] || r[`${p}_first`];
const iso = (d) => (d ? new Date(d).toISOString() : null);
const day = (d) => (d ? (typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10)) : null);

/** Requests to answer and mail (as sender) and books on the way (as requester). */
export async function myRequests(db, memberId, now = new Date()) {
  const rows = await db.query(
    `SELECT r.id, r.status, r.requester_id, r.sender_id, r.requested_at, r.accepted_at, r.mail_by, r.mailed_at, r.tracking, r.credits_held, r.requester_note, r.mail_note, r.sender_sees_at, r.address_viewed_at, r.bundle_id, r.instant_credit_at,
            EXISTS (SELECT 1 FROM postage_labels pl WHERE pl.request_id = r.id AND pl.status IN ('bought', 'in_transit', 'delivered', 'void_requested')) AS has_label,
            w.title, w.author, e.isbn,
            rq.first_name AS rq_first, rq.nickname AS rq_nick, sd.first_name AS sd_first, sd.nickname AS sd_nick,
            rq.want_smoke_free, rq.want_pet_free, rq.condition_note, sd.home_smoke_free, sd.home_pet_free,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' THEN rq.first_name || ' ' || rq.last_name END AS ship_name,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' AND r.address_viewed_at IS NOT NULL THEN a.line1 END AS line1,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' AND r.address_viewed_at IS NOT NULL THEN a.line2 END AS line2,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' AND r.address_viewed_at IS NOT NULL THEN a.city END AS city,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' AND r.address_viewed_at IS NOT NULL THEN a.state END AS state,
            CASE WHEN r.sender_id = $1 AND r.status = 'accepted' AND r.address_viewed_at IS NOT NULL THEN a.zip END AS zip
     FROM requests r
     JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     JOIN members rq ON rq.id = r.requester_id JOIN members sd ON sd.id = r.sender_id
     LEFT JOIN member_addresses a ON a.member_id = r.requester_id
     WHERE (r.sender_id = $1 AND r.status IN ('requested', 'accepted', 'mailed'))
        OR (r.requester_id = $1 AND r.status IN ('requested', 'accepted', 'mailed'))
     ORDER BY r.requested_at`, [memberId]);
  // A new request reaches the sender an hour after it's made (Liese, Dec 17), so the requester can change their mind.
  const hidden = (r) => num(r.sender_id) === memberId && r.status === 'requested' && r.sender_sees_at && new Date(r.sender_sees_at) > now;
  const toSend = [];
  const toMe = [];
  for (const r of rows) {
    if (hidden(r)) continue;
    const base = { id: num(r.id), status: r.status, title: r.title, author: r.author, isbn: r.isbn, requestedAt: iso(r.requested_at), requesterNote: r.requester_note, mailNote: r.mail_note, bundleId: num(r.bundle_id ?? r.id) };
    if (num(r.sender_id) === memberId) {
      toSend.push({
        ...base, to: name(r, 'rq'),
        answerBy: iso(new Date(new Date(r.requested_at).getTime() + DEADLINES.respondDays * 864e5)),
        mailBy: day(r.mail_by), mailedAt: iso(r.mailed_at), tracking: r.tracking,
        wants: describeHome({ want_smoke_free: r.want_smoke_free, want_pet_free: r.want_pet_free, condition_note: r.condition_note }),
        addressHidden: r.status === 'accepted' && !r.address_viewed_at, instantCredit: !!r.instant_credit_at, printedPostage: !!r.has_label,
        shipTo: r.line1 ? { name: r.ship_name, line1: r.line1, line2: r.line2, city: r.city, state: r.state, zip: r.zip } : null,
      });
    } else {
      toMe.push({ ...base, from: name(r, 'sd'), reachesSenderAt: r.status === 'requested' && r.sender_sees_at && new Date(r.sender_sees_at) > now ? iso(r.sender_sees_at) : null, canCancel: !r.address_viewed_at, mailedAt: iso(r.mailed_at), tracking: r.tracking, senderHome: describeHome({ home_smoke_free: r.home_smoke_free, home_pet_free: r.home_pet_free }).home });
    }
  }
  return { toSend, toMe };
}

/** The member's Wish List: place in line and any open 48-hour offer. */
export async function myWishes(db, memberId, now = new Date()) {
  const rows = await db.query(
    `SELECT wi.id, wi.work_id, wi.added_at, wi.on_hold, wi.auto_request, wi.not_now_used, w.title, w.author,
            (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
            o.id AS offer_id, o.expires_at
     FROM wishes wi JOIN works w ON w.id = wi.work_id
     LEFT JOIN wish_offers o ON o.member_id = wi.member_id AND o.wish_id = wi.id AND o.status = 'open' AND o.expires_at > $2
     WHERE wi.member_id = $1 ORDER BY wi.added_at`, [memberId, now]);
  const out = [];
  for (const r of rows) {
    out.push({
      id: num(r.id), workId: num(r.work_id), title: r.title, author: r.author, isbn: r.isbn, addedOn: day(r.added_at),
      onHold: r.on_hold, autoRequest: r.auto_request, notNowUsed: r.not_now_used,
      place: r.on_hold ? null : await placeInLine(db, memberId, num(r.work_id)),
      offer: r.offer_id ? { id: num(r.offer_id), expiresAt: iso(r.expires_at) } : null,
    });
  }
  return out;
}

/** Change one of your own wishes: remove it, hold it, or switch auto-request. */
export async function changeWish(db, memberId, wishId, change, now = new Date()) {
  const w = one(await db.query(`SELECT id, work_id FROM wishes WHERE id = $1 AND member_id = $2`, [wishId, memberId]));
  if (!w) throw new ClubError('not_found', 404);
  if (change.remove) {
    await db.tx(async (t) => {
      await t.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE wish_id = $1 AND status = 'open'`, [wishId, now]);
      await t.query(`DELETE FROM wishes WHERE id = $1`, [wishId]);
    });
    return { removed: true };
  }
  if (typeof change.onHold === 'boolean') {
    await db.query(`UPDATE wishes SET on_hold = $2 WHERE id = $1`, [wishId, change.onHold]);
    if (change.onHold) { // an open offer would otherwise run out and take the wish with it
      const passOn = await db.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE wish_id = $1 AND status = 'open' RETURNING copy_id`, [wishId, now]);
      for (const x of passOn) await offerCopy(db, num(x.copy_id), now);
    }
  }
  if (typeof change.autoRequest === 'boolean') await db.query(`UPDATE wishes SET auto_request = $2 WHERE id = $1`, [wishId, change.autoRequest]);
  return { ok: true };
}

/** The member's Bookshelf: copies posted and not yet gone, with whether someone has asked. */
export async function myShelf(db, memberId, now = new Date()) {
  const rows = await db.query(
    `SELECT pc.id, pc.isbn, pc.condition_note, pc.posted_at, w.title, w.author,
            (SELECT r.status FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed') AND (r.status <> 'requested' OR r.sender_sees_at IS NULL OR r.sender_sees_at <= $2) LIMIT 1) AS req,
            (SELECT count(*)::int FROM wishes x WHERE x.work_id = w.id AND x.member_id <> $1) AS wishers
     FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE pc.member_id = $1 AND pc.removed_at IS NULL ORDER BY pc.posted_at DESC`, [memberId, now]);
  return rows.map((r) => ({ id: num(r.id), isbn: r.isbn, title: r.title, author: r.author, note: r.condition_note, postedOn: day(r.posted_at), requested: r.req, wishers: r.wishers }));
}

const FORMAT_OK = new Set(['paperback', 'hardcover', 'audio_cd', 'other']);

/**
 * Post a book by ISBN. Unknown ISBNs are looked up (Open Library, Google Books) and added to the
 * catalog. If someone is waiting, the first in line is offered it straight away.
 */
export async function postBook(db, memberId, raw, { note = null, format = 'paperback', lookup = {}, now = new Date() } = {}) {
  const isbn = toIsbn13(raw);
  if (!isbn) throw new ClubError('bad_isbn');
  if (!FORMAT_OK.has(format)) throw new ClubError('bad_request');
  const m = one(await db.query(`SELECT id FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!m) throw new ClubError('not_a_member', 403);
  let workId = await workForIsbn(db, isbn);
  if (!workId) {
    const info = await lookupBook(db, isbn, { ...lookup, now });
    if (!info.found || !info.title) throw new ClubError('unknown_isbn');
    workId = await db.tx(async (t) => {
      const again = await workForIsbn(t, isbn);
      if (again) return again;
      const w = one(await t.query(`INSERT INTO works (title, author) VALUES ($1, $2) RETURNING id`, [info.title, info.authors || 'Unknown']));
      await t.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3)`, [isbn, w.id, format]);
      return num(w.id);
    });
  }
  return shelve(db, memberId, isbn, workId, note, now);
}

/** Put the copy on the shelf, continue its journey, and offer it to whoever is waiting. */
async function shelve(db, memberId, isbn, workId, note, now) {
  const c = one(await db.query(`INSERT INTO posted_copies (member_id, isbn, condition_note, posted_at) VALUES ($1, $2, $3, $4) RETURNING id`,
    [memberId, isbn, note ? String(note).slice(0, 300) : null, now]));
  const w = one(await db.query(`SELECT title FROM works WHERE id = $1`, [workId]));
  const waiting = one(await db.query(`SELECT count(*)::int AS n FROM wishes WHERE work_id = $1 AND member_id <> $2`, [workId, memberId])).n;
  const homes = (await linkJourney(db, memberId, isbn, num(c.id))) + 1;
  const offered = await offerCopy(db, num(c.id), now);
  if (offered.done === 'nobody') await editionAlerts(db, num(c.id));
  await sendReminders(db, workId, memberId, isbn);
  const welcome = await maybeGiveWelcomeCredits(db, memberId, now);
  return { copyId: num(c.id), title: w.title, waiting, homes, offered: offered.done === 'offered' || offered.done === 'auto_requested', ...(welcome.given ? { welcomeCredits: welcome.credits } : {}) };
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The club number for a book with no ISBN: 29 + ten digits + an EAN check digit. */
export function clubNumber(n) {
  const core = '29' + String(n).padStart(10, '0');
  const sum = [...core].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
}
export const isClubNumber = (isbn) => /^29\d{11}$/.test(String(isbn));

/**
 * Launch list C24: post a book that has no ISBN (older books, some book-club editions) by title
 * and author. The same title, author and format share one club number, so wishes line up.
 */
export async function postWithoutIsbn(db, memberId, { title, author, format = 'paperback', note = null, now = new Date() } = {}) {
  const t = clean(title, 300); const a = clean(author, 200);
  if (t.length < 2 || a.length < 2) throw new ClubError('need_title_author');
  if (!FORMAT_OK.has(format)) throw new ClubError('bad_request');
  const m = one(await db.query(`SELECT id FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!m) throw new ClubError('not_a_member', 403);
  const { isbn, workId } = await db.tx(async (q) => {
    await q.query(`SELECT pg_advisory_xact_lock(2024)`); // two members posting the same old book at once
    const same = one(await q.query(
      `SELECT e.isbn, e.work_id FROM editions e JOIN works w ON w.id = e.work_id
       WHERE e.isbn LIKE '29%' AND e.format = $3 AND lower(w.title) = lower($1) AND lower(w.author) = lower($2) LIMIT 1`, [t, a, format]));
    if (same) return { isbn: same.isbn, workId: num(same.work_id) };
    const work = one(await q.query(`SELECT id FROM works WHERE lower(title) = lower($1) AND lower(author) = lower($2) ORDER BY id LIMIT 1`, [t, a]))
      || one(await q.query(`INSERT INTO works (title, author) VALUES ($1, $2) RETURNING id`, [t, a]));
    const n = one(await q.query(`SELECT nextval('club_book_numbers') AS n`)).n;
    const code = clubNumber(n);
    await q.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3)`, [code, work.id, format]);
    return { isbn: code, workId: num(work.id) };
  });
  return { ...(await shelve(db, memberId, isbn, workId, note, now)), clubNumber: isbn };
}

/** Change the condition note on one of your copies (not while someone has asked for it). */
export async function setCopyNote(db, memberId, copyId, note) {
  return db.tx(async (t) => {
    const c = one(await t.query(`SELECT id FROM posted_copies WHERE id = $1 AND member_id = $2 AND removed_at IS NULL FOR UPDATE`, [copyId, memberId]));
    if (!c) throw new ClubError('not_found', 404);
    const busy = one(await t.query(`SELECT 1 FROM requests WHERE copy_id = $1 AND status IN ('requested', 'accepted', 'mailed')`, [copyId]));
    if (busy) throw new ClubError('note_locked', 409);
    const v = clean(note, 300) || null;
    await t.query(`UPDATE posted_copies SET condition_note = $2 WHERE id = $1`, [copyId, v]);
    return { note: v };
  });
}

/** Take a copy off the shelf (not while someone's request for it is open). */
export async function removeFromShelf(db, memberId, copyId, now = new Date()) {
  return db.tx(async (t) => {
    const c = one(await t.query(`SELECT id FROM posted_copies WHERE id = $1 AND member_id = $2 AND removed_at IS NULL FOR UPDATE`, [copyId, memberId]));
    if (!c) throw new ClubError('not_found', 404);
    const busy = one(await t.query(`SELECT 1 FROM requests WHERE copy_id = $1 AND status IN ('requested', 'accepted', 'mailed')`, [copyId]));
    if (busy) throw new ClubError('copy_requested', 409);
    await t.query(`UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE copy_id = $1 AND status = 'open'`, [copyId, now]);
    await t.query(`UPDATE posted_copies SET removed_at = $2 WHERE id = $1`, [copyId, now]);
    return { removed: true };
  });
}
