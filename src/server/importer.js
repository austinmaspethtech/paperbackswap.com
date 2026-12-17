// Moves the old PaperBackSwap data (Daniel's export, as CSV files) into the new database.
// Written before we've seen the export, so column names are guessed generously (ALIASES below);
// adjust them once the real files arrive. Safe to rehearse: dryRun rolls everything back and
// returns the same report. Reconciliation must show zero differences before cutover.
import { one, num } from './db.js';
import { toIsbn13 } from './metadata.js';

/** Minimal RFC 4180 CSV parser: quotes, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// Our field name → old column names we'd expect to see (first match wins).
export const ALIASES = {
  member_id: ['member_id', 'memberid', 'mid', 'user_id', 'userid', 'id'],
  email: ['email', 'email_address', 'emailaddress'],
  first_name: ['first_name', 'firstname', 'fname', 'first'],
  last_name: ['last_name', 'lastname', 'lname', 'last'],
  nickname: ['nickname', 'screen_name', 'screenname', 'username', 'user_name', 'display_name'],
  joined: ['join_date', 'joined', 'date_joined', 'signup_date', 'created', 'created_at'],
  status: ['status', 'account_status', 'active'],
  password_hash: ['password', 'password_hash', 'pass', 'pwd', 'passwd'],
  line1: ['address1', 'address_1', 'address', 'street', 'line1', 'addr1'],
  line2: ['address2', 'address_2', 'line2', 'addr2', 'apt'],
  city: ['city', 'town'],
  state: ['state', 'st', 'province'],
  zip: ['zip', 'zipcode', 'zip_code', 'postal_code', 'postcode'],
  level: ['membership', 'membership_type', 'level', 'type', 'plan'],
  starts: ['start_date', 'starts', 'begin_date', 'start'],
  ends: ['end_date', 'ends', 'expires', 'expiration', 'expire_date', 'exp_date'],
  credits: ['credits', 'book_credits', 'credit_balance', 'balance'],
  free_swaps: ['free_swaps', 'freeswaps', 'free_swap_balance'],
  money: ['pbs_money', 'pbsmoney', 'money', 'cash', 'cash_balance'],
  isbn: ['isbn', 'isbn13', 'isbn_13', 'isbn10', 'isbn_10', 'ean'],
  title: ['title', 'book_title', 'name'],
  author: ['author', 'authors', 'author_name'],
  format: ['format', 'binding', 'type', 'book_type'],
  genre: ['genre', 'category', 'subject'],
  condition: ['condition', 'condition_note', 'notes', 'note', 'comments'],
  posted: ['date_posted', 'posted', 'posted_at', 'date_added', 'added'],
  added: ['date_added', 'added', 'wish_date', 'created', 'created_at'],
  on_hold: ['on_hold', 'hold', 'onhold'],
  auto_request: ['auto_request', 'autorequest', 'auto'],
  request_id: ['request_id', 'requestid', 'rid', 'id'],
  requester_id: ['requester_id', 'requester', 'to_member', 'to_member_id', 'receiver_id'],
  sender_id: ['sender_id', 'sender', 'from_member', 'from_member_id', 'owner_id'],
  requested: ['request_date', 'requested', 'requested_at', 'date_requested'],
  accepted: ['accept_date', 'accepted', 'accepted_at', 'date_accepted'],
  mailed: ['mail_date', 'mailed', 'mailed_at', 'date_mailed', 'ship_date'],
  rating: ['rating', 'stars', 'score'],
  review: ['review', 'review_text', 'body', 'text', 'comment'],
  reviewed: ['review_date', 'date', 'created', 'created_at', 'posted'],
};

const get = (row, field) => { for (const k of ALIASES[field]) if (row[k] !== undefined && row[k] !== '') return row[k]; return null; };
const date = (v) => { if (!v) return null; const d = new Date(/^\d+$/.test(v) ? Number(v) * 1000 : v); return isNaN(d) ? null : d; };
const truthy = (v) => /^(1|y|yes|true|t|on)$/i.test(String(v || ''));
const LEVEL = (v) => { const s = String(v || '').toLowerCase(); return s.startsWith('stand') || s === 's' || s === '2' ? 'standard' : s.startsWith('lim') || s === 'l' || s === '1' ? 'limited' : null; };
const FORMAT = (v) => { const s = String(v || '').toLowerCase(); return /hard/.test(s) ? 'hardcover' : /audio|cd/.test(s) ? 'audio_cd' : /paper|soft|mass|trade/.test(s) || !s ? 'paperback' : 'other'; };
const STATUS = (v) => { const s = String(v || 'active').toLowerCase(); return /close|delet|cancel/.test(s) ? 'closed' : /frozen|suspend|ban|0|inactive/.test(s) ? 'frozen' : 'active'; };
const REQ = (v) => { const s = String(v || '').toLowerCase(); return /mail|ship|sent/.test(s) ? 'mailed' : /accept|confirm/.test(s) ? 'accepted' : /pend|request|open|new/.test(s) ? 'requested' : null; };

async function insertMany(t, table, cols, rows, returning = '') {
  const out = [];
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const params = [];
    const values = chunk.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(', ')})`).join(', ');
    const res = await t.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${values} ${returning}`, params);
    out.push(...res);
  }
  return out;
}

class DryRun extends Error {}

/**
 * importAll(db, files, { dryRun }) where files = { members, addresses, memberships, balances, books,
 * bookshelf, wishlist, requests, reviews } (each an array of parsed CSV rows; any may be missing).
 * Returns a report: counts, rows skipped with reasons (by line), and the balance reconciliation.
 */
export async function importAll(db, files, { dryRun = true, now = new Date() } = {}) {
  const report = { dryRun, counts: {}, skipped: [], reconciliation: { checked: 0, differences: [] } };
  const skip = (file, line, why) => { if (report.skipped.length < 500) report.skipped.push({ file, line, why }); report.counts[`${file}_skipped`] = (report.counts[`${file}_skipped`] || 0) + 1; };
  try {
    await db.tx(async (t) => {
      // Old history must not send swap emails (see the requests_email trigger, migration 150).
      await t.query(`SELECT set_config('pbs.no_email', 'on', true)`);
      // Members
      const memberRows = [];
      const seenEmail = new Set();
      (files.members || []).forEach((r, i) => {
        const id = get(r, 'member_id'), email = String(get(r, 'email') || '').toLowerCase();
        if (!id || !/^\d+$/.test(id)) return skip('members', i + 2, 'no member id');
        if (!/^[^@\s]+@[^@\s]+$/.test(email)) return skip('members', i + 2, 'no valid email');
        if (seenEmail.has(email)) return skip('members', i + 2, 'duplicate email');
        seenEmail.add(email);
        const nick = get(r, 'nickname');
        memberRows.push([Number(id), email, get(r, 'first_name') || '', get(r, 'last_name') || '', nick ? `${nick}` : null, get(r, 'password_hash'), get(r, 'password_hash') ? 'legacy' : 'argon2id', STATUS(get(r, 'status')), (date(get(r, 'joined')) || now).toISOString().slice(0, 10)]);
      });
      // Nicknames must be unique in the new system: later duplicates lose theirs (logged).
      const seenNick = new Set();
      for (const r of memberRows) { if (r[4]) { const k = r[4].toLowerCase(); if (seenNick.has(k)) { skip('members', 0, `nickname "${r[4]}" used twice; kept for the first member only`); r[4] = null; } else seenNick.add(k); } }
      const ins = await insertMany(t, 'members', ['legacy_id', 'email', 'first_name', 'last_name', 'nickname', 'password_hash', 'password_scheme', 'status', 'joined_on'], memberRows, 'RETURNING id, legacy_id');
      const M = new Map(ins.map((r) => [String(r.legacy_id), num(r.id)]));
      report.counts.members = M.size;
      const mid = (v) => M.get(String(v ?? ''));

      // Addresses
      const addr = [];
      (files.addresses || files.members || []).forEach((r, i) => {
        const id = mid(get(r, 'member_id')); if (!id) return;
        const line1 = get(r, 'line1'), city = get(r, 'city'), state = String(get(r, 'state') || '').toUpperCase().slice(0, 2), zip = get(r, 'zip');
        if (!line1 || !city || state.length !== 2 || !zip) { if (files.addresses) skip('addresses', i + 2, 'incomplete address'); return; }
        addr.push([id, line1, get(r, 'line2'), city, state, zip]);
      });
      const uniqAddr = [...new Map(addr.map((a) => [a[0], a])).values()];
      await insertMany(t, 'member_addresses', ['member_id', 'line1', 'line2', 'city', 'state', 'zip'], uniqAddr);
      report.counts.addresses = uniqAddr.length;

      // Memberships (A la Carte has no row)
      const ms = [];
      (files.memberships || []).forEach((r, i) => {
        const id = mid(get(r, 'member_id')), level = LEVEL(get(r, 'level')), s = date(get(r, 'starts')), e = date(get(r, 'ends'));
        if (!id) return skip('memberships', i + 2, 'unknown member');
        if (!level) return; // A la Carte or unknown: no paid membership
        if (!s || !e || e <= s) return skip('memberships', i + 2, 'bad dates');
        ms.push([id, level, s.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]);
      });
      await insertMany(t, 'memberships', ['member_id', 'level', 'starts_on', 'ends_on'], ms);
      report.counts.memberships = ms.length;

      // Opening balances: one ledger entry per kind, tagged so a re-run can't double them.
      const expected = new Map();
      const led = [];
      (files.balances || []).forEach((r, i) => {
        const legacy = get(r, 'member_id'), id = mid(legacy);
        if (!id) return skip('balances', i + 2, 'unknown member');
        const credits = Number(get(r, 'credits') || 0), free = Number(get(r, 'free_swaps') || 0), cents = Math.round(Number(String(get(r, 'money') || '0').replace(/[$,]/g, '')) * 100);
        if (![credits, free, cents].every(Number.isFinite) || !Number.isInteger(credits) || !Number.isInteger(free)) return skip('balances', i + 2, 'not a number');
        expected.set(id, { credits, freeSwaps: free, moneyCents: cents });
        for (const [kind, amt] of [['credit', credits], ['free_swap', free], ['money_cents', cents]]) if (amt) led.push([id, kind, amt, 'opening_balance', `legacy:${legacy}:${kind}`]);
      });
      await insertMany(t, 'ledger_entries', ['member_id', 'kind', 'amount', 'reason', 'external_ref'], led);

      // Books: one work per title + author, one edition per ISBN.
      const works = new Map();
      const editions = new Map();
      (files.books || []).forEach((r, i) => {
        const isbn = toIsbn13(get(r, 'isbn')), title = get(r, 'title'), author = get(r, 'author') || 'Unknown';
        if (!isbn) return skip('books', i + 2, 'bad ISBN');
        if (!title) return skip('books', i + 2, 'no title');
        const key = `${title.toLowerCase()}\u0001${author.toLowerCase()}`;
        if (!works.has(key)) works.set(key, [title, author, get(r, 'genre')]);
        if (!editions.has(isbn)) editions.set(isbn, [key, FORMAT(get(r, 'format'))]);
      });
      const wrows = await insertMany(t, 'works', ['title', 'author', 'genre'], [...works.values()], 'RETURNING id, title, author');
      const W = new Map(wrows.map((w) => [`${w.title.toLowerCase()}\u0001${w.author.toLowerCase()}`, num(w.id)]));
      await insertMany(t, 'editions', ['isbn', 'work_id', 'format'], [...editions].map(([isbn, [key, f]]) => [isbn, W.get(key), f]));
      report.counts.works = W.size;
      report.counts.editions = editions.size;
      const workOf = (raw) => { const e = editions.get(toIsbn13(raw)); return e ? W.get(e[0]) : null; };

      // Bookshelves
      const shelf = [];
      (files.bookshelf || []).forEach((r, i) => {
        const id = mid(get(r, 'member_id')), isbn = toIsbn13(get(r, 'isbn'));
        if (!id) return skip('bookshelf', i + 2, 'unknown member');
        if (!isbn || !editions.has(isbn)) return skip('bookshelf', i + 2, 'ISBN not in books');
        shelf.push([id, isbn, get(r, 'condition'), (date(get(r, 'posted')) || now).toISOString()]);
      });
      await insertMany(t, 'posted_copies', ['member_id', 'isbn', 'condition_note', 'posted_at'], shelf);
      report.counts.bookshelf = shelf.length;

      // Wish Lists keep their dates, so everyone keeps their place in line.
      const wishes = new Map();
      (files.wishlist || []).forEach((r, i) => {
        const id = mid(get(r, 'member_id')), w = workOf(get(r, 'isbn'));
        if (!id) return skip('wishlist', i + 2, 'unknown member');
        if (!w) return skip('wishlist', i + 2, 'ISBN not in books');
        const added = date(get(r, 'added'));
        if (!added) return skip('wishlist', i + 2, 'no date added (place in line unknown)');
        const k = `${id}:${w}`;
        if (!wishes.has(k) || wishes.get(k)[2] > added.toISOString()) wishes.set(k, [id, w, added.toISOString(), truthy(get(r, 'on_hold')), truthy(get(r, 'auto_request'))]);
      });
      await insertMany(t, 'wishes', ['member_id', 'work_id', 'added_at', 'on_hold', 'auto_request'], [...wishes.values()]);
      report.counts.wishes = wishes.size;

      // Open requests. The old balances already had the requester's credit taken off, so no hold entry here;
      // the usual rules pay the sender on receipt or give the credit back on cancel.
      let reqs = 0;
      for (const [i, r] of (files.requests || []).entries()) {
        const status = REQ(get(r, 'status')); if (!status) continue; // closed history isn't needed to run the club
        const rq = mid(get(r, 'requester_id')), sd = mid(get(r, 'sender_id')), isbn = toIsbn13(get(r, 'isbn'));
        if (!rq || !sd) { skip('requests', i + 2, 'unknown member'); continue; }
        if (!isbn || !editions.has(isbn)) { skip('requests', i + 2, 'ISBN not in books'); continue; }
        if (rq === sd) { skip('requests', i + 2, 'member requested from themselves'); continue; }
        const requested = date(get(r, 'requested')) || now, accepted = date(get(r, 'accepted')), mailed = date(get(r, 'mailed'));
        const copy = one(await t.query(`INSERT INTO posted_copies (member_id, isbn, posted_at) VALUES ($1, $2, $3) RETURNING id`, [sd, isbn, requested.toISOString()]));
        const mailBy = accepted ? new Date(accepted.getTime() + 5 * 864e5).toISOString().slice(0, 10) : null;
        await t.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, requested_at, accepted_at, mail_by, mailed_at, address_viewed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [copy.id, rq, sd, status, Number(get(r, 'credits')) === 2 ? 2 : 1, requested.toISOString(), accepted?.toISOString() || null, mailBy, mailed?.toISOString() || null,
           ['accepted', 'mailed'].includes(status) ? (accepted || requested).toISOString() : null]); // already accepted on the old site: the address was out
        reqs++;
      }
      report.counts.open_requests = reqs;

      // Reviews
      const revs = new Map();
      (files.reviews || []).forEach((r, i) => {
        const id = mid(get(r, 'member_id')), w = workOf(get(r, 'isbn')), rating = Number(get(r, 'rating'));
        if (!id || !w) return skip('reviews', i + 2, 'unknown member or book');
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return skip('reviews', i + 2, 'rating not 1 to 5');
        revs.set(`${id}:${w}`, [w, id, rating, (get(r, 'review') || '').slice(0, 5000) || null, (date(get(r, 'reviewed')) || now).toISOString()]);
      });
      await insertMany(t, 'reviews', ['work_id', 'member_id', 'rating', 'body', 'created_at'], [...revs.values()]);
      report.counts.reviews = revs.size;

      // Reconciliation: every member's new balance must equal the old one exactly. One set-based
      // comparison (a per-member loop took minutes at 100K members; see scripts/rehearse-import.mjs).
      await t.query(`CREATE TEMP TABLE import_expected (member_id bigint PRIMARY KEY, credits bigint, free_swaps bigint, money_cents bigint) ON COMMIT DROP`);
      await insertMany(t, 'import_expected', ['member_id', 'credits', 'free_swaps', 'money_cents'], [...expected].map(([id, w]) => [id, w.credits, w.freeSwaps, w.moneyCents]));
      report.reconciliation.checked = expected.size;
      const diffs = await t.query(`
        SELECT e.member_id, e.credits AS e_credits, b.credits AS g_credits, e.free_swaps AS e_free, b.free_swaps AS g_free, e.money_cents AS e_money, b.money_cents AS g_money
        FROM import_expected e JOIN member_balances b ON b.member_id = e.member_id
        WHERE e.credits <> b.credits OR e.free_swaps <> b.free_swaps OR e.money_cents <> b.money_cents
        ORDER BY e.member_id LIMIT 500`);
      for (const d of diffs) {
        for (const [field, a, b] of [['credits', d.e_credits, d.g_credits], ['freeSwaps', d.e_free, d.g_free], ['moneyCents', d.e_money, d.g_money]]) {
          if (num(a) !== num(b) && report.reconciliation.differences.length < 500) report.reconciliation.differences.push({ memberId: num(d.member_id), field, expected: num(a), got: num(b) });
        }
      }
      if (dryRun) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  report.ok = report.reconciliation.differences.length === 0;
  return report;
}
