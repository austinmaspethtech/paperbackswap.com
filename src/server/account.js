// My Account, Transaction History, book lists (Reminder List, TBR Pile, Books I've Read),
// Giving, member reviews, and the public Top 100s and Honor Roll.
import { ClubError, one, num } from './db.js';
import { balances, membershipOf, offerCopy, availableCopies, LATE_OK, LATE_DAYS } from './club.js';
import { ensureWork } from './services.js';
import { sendingRecords } from './senders.js';
import { INSTANT_CREDIT } from '../lib/rules.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);

// US states, DC, territories, and the military "states" AA, AE, AP (APO/FPO/DPO).
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP AA AE AP'.split(' '));
const MILITARY = new Set(['AA', 'AE', 'AP']);

// ---------- My Account ----------

export async function account(db, memberId, now = new Date()) {
  const m = one(await db.query(
    `SELECT id, email, first_name, last_name, nickname, joined_on, vacation_hold, vacation_since, shelf_hold, instant_credit_on, digest_email, offer_email, honor_roll, profile_public, favorite_genres, genre_email_asked, legacy_id
     FROM members WHERE id = $1`, [memberId]));
  if (!m) throw new ClubError('not_found', 404);
  const a = one(await db.query(`SELECT line1, line2, city, state, zip, military FROM member_addresses WHERE member_id = $1`, [memberId]));
  const ms = one(await db.query(`SELECT level, starts_on, ends_on FROM memberships WHERE member_id = $1 ORDER BY starts_on DESC LIMIT 1`, [memberId]));
  return {
    email: m.email, firstName: m.first_name, lastName: m.last_name, nickname: m.nickname, joinedOn: day(m.joined_on),
    vacation: m.vacation_hold, vacationSince: iso(m.vacation_since), shelfHold: m.shelf_hold,
    instantCredit: { on: m.instant_credit_on, ...(await sendingRecords(db, [memberId]))[memberId], minSends: INSTANT_CREDIT.minSends, minGoodShare: INSTANT_CREDIT.minGoodShare },
    favoriteGenres: m.favorite_genres || [],
    // The pre-ticked email box shows once, to members who joined here and have both emails off (Liese, Dec 17).
    genreEmailOffer: genreEmailEligible(m),
    prefs: { digestEmail: m.digest_email, offerEmail: m.offer_email, honorRoll: m.honor_roll, profilePublic: m.profile_public },
    address: a ? { line1: a.line1, line2: a.line2, city: a.city, state: a.state, zip: a.zip, military: a.military } : null,
    membership: { level: await membershipOf(db, memberId, now), endsOn: ms?.ends_on ? day(ms.ends_on) : null },
    balances: await balances(db, memberId),
  };
}

export async function updateProfile(db, memberId, body = {}) {
  const first = clean(body.firstName, 60);
  const last = clean(body.lastName, 60);
  if (!first || !last) throw new ClubError('name_needed');
  // Every member has a nickname (Liese's review, Dec 16): it's how members know each other and one way to sign in.
  // A nickname kept as it was is fine even if it predates today's rules (imported or Sample ones).
  const nick = clean(body.nickname, 30);
  const was = one(await db.query(`SELECT nickname FROM members WHERE id = $1`, [memberId]))?.nickname;
  if (!nick) throw new ClubError('need_nickname');
  // Nicknames are permanent (Liese, Dec 17): once chosen, only staff change one, on request (fraud).
  if (was && nick !== was) throw new ClubError('nickname_locked', 409);
  if (!was) await checkNickname(db, memberId, nick);
  await db.query(`UPDATE members SET first_name = $2, last_name = $3, nickname = $4 WHERE id = $1`, [memberId, first, last, nick]);
  return { ok: true };
}

const NICK_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$/;
export async function checkNickname(db, memberId, nick) {
  if (!NICK_RE.test(nick) || nick.includes('@')) throw new ClubError('bad_nickname');
  const taken = one(await db.query(`SELECT 1 FROM members WHERE lower(nickname) = lower($1) AND id <> $2`, [nick, memberId]));
  if (taken) throw new ClubError('nickname_taken', 409);
}

/** For members who came over without a nickname (or never chose one): pick one before going on. */
export async function chooseNickname(db, memberId, raw) {
  const nick = clean(raw, 30);
  if (!nick) throw new ClubError('need_nickname');
  await checkNickname(db, memberId, nick);
  try {
    const r = await db.query(`UPDATE members SET nickname = $2 WHERE id = $1 AND nickname IS NULL RETURNING nickname`, [memberId, nick]);
    if (!r.length) throw new ClubError('nickname_set', 409);
  } catch (e) {
    if (e.code === '23505') throw new ClubError('nickname_taken', 409);
    throw e;
  }
  return { nickname: nick };
}

export async function updateAddress(db, memberId, body = {}) {
  const line1 = clean(body.line1, 120);
  const line2 = clean(body.line2, 120) || null;
  const city = clean(body.city, 60);
  const state = clean(body.state, 2).toUpperCase();
  const zip = clean(body.zip, 10);
  if (!line1 || !city) throw new ClubError('address_incomplete');
  if (!STATES.has(state)) throw new ClubError('bad_state');
  if (!/^\d{5}(-\d{4})?$/.test(zip)) throw new ClubError('bad_zip');
  const military = MILITARY.has(state);
  await db.query(
    `INSERT INTO member_addresses (member_id, line1, line2, city, state, zip, military, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (member_id) DO UPDATE SET line1 = $2, line2 = $3, city = $4, state = $5, zip = $6, military = $7, updated_at = now()`,
    [memberId, line1, line2, city, state, zip, military]);
  return { ok: true, military };
}

const genreEmailEligible = (m) => !m.legacy_id && !m.genre_email_asked && !m.digest_email && !m.offer_email;

/**
 * Favorite genres (Liese, Dec 17). Saving them is also the one moment the Daily Digest and Wish List offer
 * emails are offered with the box already ticked: body.emails says whether it was left ticked. It is asked once,
 * only of members who joined here (imported members' choices are never changed this way) and who have both
 * emails off, so nobody's saved choice is overridden. The digest only goes out when something is waiting, and
 * an offer email only when a copy is offered, so this adds no email beyond what those two already send.
 */
export async function setFavoriteGenres(db, memberId, body = {}) {
  const asked = Array.isArray(body.genres) ? body.genres.map((g) => clean(g, 60)).filter(Boolean) : null;
  if (!asked || asked.length > 12) throw new ClubError('bad_request');
  const known = new Set((await db.query(`SELECT DISTINCT genre FROM works WHERE genre IS NOT NULL AND genre <> ''`)).map((r) => r.genre));
  const genres = [...new Set(asked)];
  if (genres.some((g) => !known.has(g))) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const m = one(await t.query(`SELECT digest_email, offer_email, genre_email_asked, legacy_id FROM members WHERE id = $1 FOR UPDATE`, [memberId]));
    if (!m) throw new ClubError('not_found', 404);
    const turnOn = genres.length > 0 && body.emails === true && genreEmailEligible(m);
    await t.query(`UPDATE members SET favorite_genres = $2::text[], genre_email_asked = genre_email_asked OR $3, digest_email = digest_email OR $4, offer_email = offer_email OR $4 WHERE id = $1`,
      [memberId, genres, genres.length > 0 && genreEmailEligible(m), turnOn]);
    return { ok: true, favoriteGenres: genres, emailsTurnedOn: turnOn };
  });
}

export async function setPrefs(db, memberId, body = {}) {
  const set = [];
  const params = [memberId];
  for (const [key, col] of [['digestEmail', 'digest_email'], ['offerEmail', 'offer_email'], ['honorRoll', 'honor_roll'], ['profilePublic', 'profile_public']]) {
    if (typeof body[key] === 'boolean') { params.push(body[key]); set.push(`${col} = $${params.length}`); }
  }
  if (body.profilePublic === true && !one(await db.query(`SELECT nickname FROM members WHERE id = $1`, [memberId]))?.nickname) throw new ClubError('need_nickname');
  // A saved email choice is made on purpose, so the genre page never offers to turn these on afterwards.
  if (typeof body.digestEmail === 'boolean' || typeof body.offerEmail === 'boolean') set.push('genre_email_asked = true');
  if (set.length) await db.query(`UPDATE members SET ${set.join(', ')} WHERE id = $1`, params);
  return { ok: true };
}

/**
 * Vacation Hold: while it's on, nobody can request the member's books and they aren't offered
 * from the Wish List (except auto-request wishes, which still order for them). Turning it off
 * puts their free copies back in front of the members waiting for them.
 */
export async function setVacation(db, memberId, on, now = new Date()) {
  const r = one(await db.query(
    `UPDATE members SET vacation_hold = $2, vacation_since = CASE WHEN $2 THEN $3::timestamptz ELSE NULL END WHERE id = $1 AND status = 'active' RETURNING id`,
    [memberId, !!on, now]));
  if (!r) throw new ClubError('not_a_member', 403);
  if (on) { // an open offer would run out and cost the wish its place; pass those copies on
    const passOn = await db.query(
      `UPDATE wish_offers SET status = 'withdrawn', responded_at = $2 WHERE member_id = $1 AND status = 'open' RETURNING copy_id`, [memberId, now]);
    for (const x of passOn) await offerCopy(db, Number(x.copy_id), now);
  }
  const offered = on ? 0 : await offerShelf(db, memberId, now);
  return { vacation: !!on, offered };
}

/** The member's books are requestable again: offer each one to whoever is waiting. */
async function offerShelf(db, memberId, now) {
  let offered = 0;
  const works = await db.query(
    `SELECT DISTINCT e.work_id FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE pc.member_id = $1 AND pc.removed_at IS NULL`, [memberId]);
  for (const w of works) {
    for (const c of await availableCopies(db, num(w.work_id))) {
      const o = await offerCopy(db, c, now);
      if (o.done === 'offered' || o.done === 'auto_requested') offered++;
    }
  }
  return offered;
}

/** Instant Credit on or off for this sender (Dec 18). It only applies to books mailed with PBS Printable Postage. */
export async function setInstantCredit(db, memberId, on) {
  const r = one(await db.query(`UPDATE members SET instant_credit_on = $2 WHERE id = $1 AND status = 'active' RETURNING instant_credit_on`, [memberId, !!on]));
  if (!r) throw new ClubError('not_a_member', 403);
  return { instantCredit: r.instant_credit_on };
}

/** Launch list C24: pause only the Bookshelf. Wish List offers keep coming. */
export async function setShelfHold(db, memberId, on, now = new Date()) {
  const r = one(await db.query(`UPDATE members SET shelf_hold = $2 WHERE id = $1 AND status = 'active' RETURNING vacation_hold`, [memberId, !!on]));
  if (!r) throw new ClubError('not_a_member', 403);
  const offered = on || r.vacation_hold ? 0 : await offerShelf(db, memberId, now);
  return { shelfHold: !!on, offered };
}

// ---------- Transaction History ----------

const REASON = {
  opening_balance: 'Balance brought over',
  request_hold: 'Requested a book',
  request_return: 'Request closed, credit returned',
  late_arrival: 'Book arrived after all',
  mailed_credit: 'Book you mailed arrived',
  instant_credit: 'Instant Credit: you mailed a book with Printable Postage',
  swap_fee: 'Swap Fee',
  free_swap_used: 'Free Swap used',
  purchase: 'Kiosk purchase',
  staff_adjustment: 'Adjusted by the PBS team',
  market_purchase: 'PBS Market order',
  kiosk_fee: 'Kiosk fee',
  market_refund: 'PBS Market refund',
  donation: 'Gift to a cause',
  school_gift: 'Gift to a school',
  new_member_bonus: 'Welcome Credits', swap_fee_refund: 'Swap Fee back', free_swap_returned: 'Free Swap back', free_swaps_expired: 'Free Swaps ended with your membership year', membership_free_swaps: 'Limited Free Swaps',
  new_member_bonus_swaps: 'Welcome Free Swaps',
  member_of_week: 'Member of the Week',
  welcome_back: 'Welcome back thank-you',
};

export async function history(db, memberId, { before = null, limit = 50, now = new Date() } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const params = [memberId, lim];
  let cut = '';
  if (before) { params.push(Number(before)); cut = `AND l.id < $${params.length}`; }
  const rows = await db.query(
    `SELECT l.id, l.kind, l.amount, l.reason, l.request_id, l.created_at, w.title, coalesce(o.nickname, o.first_name || ' ' || left(o.last_name, 1) || '.') AS person
     FROM ledger_entries l
     LEFT JOIN requests r ON r.id = l.request_id
     LEFT JOIN members o ON o.id = CASE WHEN r.sender_id = $1 THEN r.requester_id ELSE r.sender_id END
     LEFT JOIN posted_copies pc ON pc.id = r.copy_id
     LEFT JOIN editions e ON e.isbn = pc.isbn
     LEFT JOIN works w ON w.id = e.work_id
     WHERE l.member_id = $1 ${cut} ORDER BY l.id DESC LIMIT $2`, params);
  const swaps = await db.query(
    `SELECT r.id, r.status, r.requested_at, r.mailed_at, r.closed_at, r.accepted_at, r.arrived_late_at, r.credits_held, w.title, w.author,
            CASE WHEN r.sender_id = $1 THEN 'sent' ELSE 'received' END AS side, coalesce(o.nickname, o.first_name || ' ' || left(o.last_name, 1) || '.') AS person
     FROM requests r JOIN members o ON o.id = CASE WHEN r.sender_id = $1 THEN r.requester_id ELSE r.sender_id END
     JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE (r.sender_id = $1 OR r.requester_id = $1) AND r.closed_at IS NOT NULL
       AND NOT (r.sender_id = $1 AND r.status = 'canceled_by_requester' AND r.sender_sees_at IS NOT NULL AND r.closed_at < r.sender_sees_at)
     ORDER BY r.closed_at DESC LIMIT 200`, [memberId]);
  // Books mailed to you that haven't been marked received yet, so you can mark them from here.
  const onTheWay = await db.query(
    `SELECT r.id, r.mailed_at, w.title, w.author FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.requester_id = $1 AND r.status = 'mailed' ORDER BY r.mailed_at DESC LIMIT 50`, [memberId]);
  return {
    onTheWay: onTheWay.map((s) => ({ id: num(s.id), title: s.title, author: s.author, mailedOn: day(s.mailed_at) })),
    entries: rows.map((l) => ({ id: num(l.id), kind: l.kind, amount: num(l.amount), what: REASON[l.reason] || l.reason, title: l.title || null, person: l.person || null, at: iso(l.created_at) })),
    more: rows.length === lim ? num(rows[rows.length - 1].id) : null,
    swaps: swaps.map((s) => ({
      id: num(s.id), side: s.side, status: s.status, title: s.title, author: s.author, person: s.person, requestedOn: day(s.requested_at), closedOn: day(s.closed_at),
      arrivedLate: !!s.arrived_late_at, credits: s.credits_held,
      // C25: the requester can still say it arrived (docs/questions.md 7).
      canMarkArrived: s.side === 'received' && LATE_OK.includes(s.status) && !!s.accepted_at && now - new Date(s.closed_at) <= LATE_DAYS * 864e5,
    })),
    totals: one(await db.query(
      `SELECT count(*) FILTER (WHERE sender_id = $1 AND status IN ('received', 'received_with_problem'))::int AS sent,
              count(*) FILTER (WHERE requester_id = $1 AND status IN ('received', 'received_with_problem'))::int AS received
       FROM requests WHERE sender_id = $1 OR requester_id = $1`, [memberId])),
  };
}

// ---------- Book lists ----------

const LISTS = new Set(['reminder', 'tbr', 'read']);

export async function myLists(db, memberId) {
  const rows = await db.query(
    `SELECT l.id, l.list, l.added_at, w.id AS work_id, w.title, w.author,
            (SELECT min(e.isbn) FROM editions e WHERE e.work_id = w.id) AS isbn,
            (SELECT count(*)::int FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn
              WHERE e.work_id = w.id AND pc.removed_at IS NULL AND pc.member_id <> $1
                AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = pc.id AND r.status IN ('requested', 'accepted', 'mailed'))) AS copies,
            EXISTS (SELECT 1 FROM wishes x WHERE x.member_id = $1 AND x.work_id = w.id) AS wished
     FROM member_lists l JOIN works w ON w.id = l.work_id WHERE l.member_id = $1 ORDER BY l.added_at DESC, l.id DESC`, [memberId]);
  const out = { reminder: [], tbr: [], read: [] };
  for (const r of rows) out[r.list].push({ id: num(r.id), workId: num(r.work_id), isbn: r.isbn, title: r.title, author: r.author, addedOn: day(r.added_at), copies: r.copies, onWishList: r.wished });
  return out;
}

const LIST_LIMIT = 1000;

export async function addToList(db, memberId, body = {}, lookup = {}, now = new Date()) {
  const list = String(body.list || '');
  if (!LISTS.has(list)) throw new ClubError('bad_request');
  let workId = body.workId ? num(body.workId) : null;
  if (workId) {
    if (!one(await db.query(`SELECT 1 FROM works WHERE id = $1`, [workId]))) throw new ClubError('not_found', 404);
  } else {
    workId = await ensureWork(db, body.isbn, lookup, now);
  }
  const n = one(await db.query(`SELECT count(*)::int AS n FROM member_lists WHERE member_id = $1 AND list = $2`, [memberId, list])).n;
  if (n >= LIST_LIMIT) throw new ClubError('list_full');
  await db.query(`INSERT INTO member_lists (member_id, work_id, list, added_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [memberId, workId, list, now]);
  if (list === 'read') await db.query(`DELETE FROM member_lists WHERE member_id = $1 AND work_id = $2 AND list = 'tbr'`, [memberId, workId]);
  const w = one(await db.query(`SELECT title FROM works WHERE id = $1`, [workId]));
  return { ok: true, workId, title: w.title };
}

export async function removeFromList(db, memberId, entryId) {
  const r = await db.query(`DELETE FROM member_lists WHERE id = $1 AND member_id = $2 RETURNING id`, [entryId, memberId]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { removed: true };
}

/** Called when a book is posted: queue a note to everyone with it on their Reminder List. */
export async function sendReminders(db, workId, posterId, isbn) {
  const rows = await db.query(
    `SELECT l.member_id, w.title FROM member_lists l JOIN works w ON w.id = l.work_id JOIN members m ON m.id = l.member_id
     WHERE l.work_id = $1 AND l.list = 'reminder' AND l.member_id <> $2 AND m.status = 'active'`, [workId, posterId]);
  for (const r of rows) {
    await db.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'reminder_posted', $2)`, [r.member_id, JSON.stringify({ title: r.title, isbn })]);
  }
  return rows.length;
}

// ---------- Giving ----------

export async function causes(db) {
  const rows = await db.query(
    `SELECT c.id, c.slug, c.name, c.description,
            coalesce(sum(d.amount) FILTER (WHERE d.kind = 'credit'), 0)::int AS credits,
            coalesce(sum(d.amount) FILTER (WHERE d.kind = 'money_cents'), 0)::int AS money_cents,
            count(DISTINCT d.member_id)::int AS givers
     FROM causes c LEFT JOIN donations d ON d.cause_id = c.id WHERE c.active GROUP BY c.id ORDER BY c.name`);
  return rows.map((c) => ({ id: num(c.id), slug: c.slug, name: c.name, description: c.description, credits: c.credits, moneyCents: c.money_cents, givers: c.givers }));
}

export async function give(db, memberId, body = {}, now = new Date()) {
  const kind = body.kind === 'money_cents' ? 'money_cents' : body.kind === 'credit' ? 'credit' : null;
  if (!kind) throw new ClubError('bad_request');
  const amount = Math.floor(Number(body.amount));
  const max = kind === 'credit' ? 100 : 100000;
  if (!Number.isFinite(amount) || amount < 1 || amount > max) throw new ClubError('bad_amount');
  const memory = clean(body.inMemoryOf, 120) || null;
  return db.tx(async (t) => {
    const m = one(await t.query(`SELECT id FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [memberId]));
    if (!m) throw new ClubError('not_a_member', 403);
    const c = one(await t.query(`SELECT id, name FROM causes WHERE id = $1 AND active`, [num(body.causeId)]));
    if (!c) throw new ClubError('not_found', 404);
    const b = await balances(t, memberId);
    if ((kind === 'credit' ? b.credits : b.moneyCents) < amount) throw new ClubError('not_enough_to_give');
    const d = one(await t.query(`INSERT INTO donations (member_id, cause_id, kind, amount, in_memory_of, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [memberId, c.id, kind, amount, memory, now]));
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref, created_at) VALUES ($1, $2, $3, 'donation', $4, $5)`,
      [memberId, kind, -amount, `donation:${d.id}`, now]);
    return { ok: true, cause: c.name, kind, amount };
  });
}

// ---------- Reviews ----------

export async function myReview(db, memberId, workId) {
  const r = one(await db.query(`SELECT id, rating, body FROM reviews WHERE member_id = $1 AND work_id = $2`, [memberId, workId]));
  return r ? { id: num(r.id), rating: r.rating, body: r.body } : null;
}

export async function writeReview(db, memberId, workId, body = {}, now = new Date()) {
  const rating = Math.round(Number(body.rating));
  if (!(rating >= 1 && rating <= 5)) throw new ClubError('bad_rating');
  const text = clean(body.body, 5000) || null;
  if (!one(await db.query(`SELECT 1 FROM works WHERE id = $1`, [workId]))) throw new ClubError('not_found', 404);
  if (!one(await db.query(`SELECT 1 FROM members WHERE id = $1 AND status = 'active'`, [memberId]))) throw new ClubError('not_a_member', 403);
  await db.query(
    `INSERT INTO reviews (work_id, member_id, rating, body, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (member_id, work_id) DO UPDATE SET rating = $3, body = $4, updated_at = $5`,
    [workId, memberId, rating, text, now]);
  return { ok: true };
}

export async function removeReview(db, memberId, workId) {
  await db.query(`DELETE FROM reviews WHERE member_id = $1 AND work_id = $2`, [memberId, workId]);
  return { removed: true };
}

// ---------- Top 100s and Honor Roll (public) ----------

export async function top100(db) {
  const wished = await db.query(
    `SELECT w.id, w.title, w.author, count(*)::int AS n, (SELECT min(e.isbn) FROM editions e WHERE e.work_id = w.id) AS isbn
     FROM wishes x JOIN works w ON w.id = x.work_id GROUP BY w.id ORDER BY n DESC, w.title LIMIT 100`);
  const swapped = await db.query(
    `SELECT w.id, w.title, w.author, count(*)::int AS n, (SELECT min(e.isbn) FROM editions e WHERE e.work_id = w.id) AS isbn
     FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.status IN ('received', 'received_with_problem') AND r.closed_at > now() - interval '365 days'
     GROUP BY w.id ORDER BY n DESC, w.title LIMIT 100`);
  const shape = (r) => ({ workId: num(r.id), title: r.title, author: r.author, isbn: r.isbn, count: r.n });
  return { wished: wished.map(shape), swapped: swapped.map(shape) };
}

/** Members who chose to be listed (and have a nickname), by books mailed and received in the last year. */
export async function honorRoll(db) {
  const rows = await db.query(
    `SELECT m.nickname, count(*)::int AS mailed
     FROM requests r JOIN members m ON m.id = r.sender_id
     WHERE m.honor_roll AND m.nickname IS NOT NULL AND m.status = 'active'
       AND r.status IN ('received', 'received_with_problem') AND r.closed_at > now() - interval '365 days'
     GROUP BY m.id ORDER BY mailed DESC, m.nickname LIMIT 100`);
  return rows.map((r) => ({ nickname: r.nickname, mailed: r.mailed }));
}
