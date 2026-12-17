// Club Wish List, Box-O-Books, Book Journal and the PBS Market.
import { ClubError, one, num } from './db.js';
import { PRICES } from '../lib/rules.js';
import { addWish, placeInLine, workForIsbn, balances } from './club.js';
import { lookupBook, toIsbn13 } from './metadata.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const who = (p) => `coalesce(${p}.nickname, ${p}.first_name)`;

// ---------- Club Wish List ----------

/** The work for an ISBN, adding it to the catalog from the book lookup if we haven't seen it. */
export async function ensureWork(db, raw, lookup = {}, now = new Date()) {
  const isbn = toIsbn13(raw);
  if (!isbn) throw new ClubError('bad_isbn');
  const known = await workForIsbn(db, isbn);
  if (known) return known;
  const info = await lookupBook(db, isbn, { ...lookup, now });
  if (!info.found || !info.title) throw new ClubError('unknown_isbn');
  return db.tx(async (t) => {
    const again = await workForIsbn(t, isbn);
    if (again) return again;
    const w = one(await t.query(`INSERT INTO works (title, author) VALUES ($1, $2) RETURNING id`, [info.title, info.authors || 'Unknown']));
    await t.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, 'paperback')`, [isbn, w.id]);
    return num(w.id);
  });
}

/** Wish for any book by ISBN, even one no member has ever posted. */
export async function wishByIsbn(db, memberId, raw, lookup = {}, now = new Date()) {
  const workId = await ensureWork(db, raw, lookup, now);
  const r = await addWish(db, memberId, workId, now);
  return { ...r, workId, place: await placeInLine(db, memberId, workId) };
}

/** The most-wanted books with no copy on any shelf right now. */
export async function clubWishList(db, limit = 50) {
  const rows = await db.query(
    `SELECT w.id, w.title, w.author, (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn, count(*)::int AS wishers, min(wi.added_at) AS since
     FROM wishes wi JOIN works w ON w.id = wi.work_id
     WHERE NOT EXISTS (SELECT 1 FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE e.work_id = w.id AND pc.removed_at IS NULL)
     GROUP BY w.id ORDER BY wishers DESC, since LIMIT $1`, [Math.min(Number(limit) || 50, 200)]);
  return rows.map((r) => ({ workId: num(r.id), title: r.title, author: r.author, isbn: r.isbn, wishers: r.wishers, since: day(r.since) }));
}

// ---------- Subscriptions (Box-O-Books, Book Journal) ----------

export async function hasService(db, memberId, service, now = new Date()) {
  return !!one(await db.query(`SELECT 1 FROM subscriptions WHERE member_id = $1 AND service = $2 AND starts_on <= $3 AND ends_on >= $3`, [memberId, service, day(now)]));
}
async function needService(db, memberId, service, now) {
  if (!(await hasService(db, memberId, service, now))) throw new ClubError(`needs_${service}`, 403);
}

/** Staff: give a member a year of a service (until Kiosk payments exist). Logged. */
export async function grantService(db, staffId, memberId, service, note, now = new Date()) {
  if (!['box_o_books', 'book_journal'].includes(service)) throw new ClubError('bad_request');
  const n = clean(note, 500);
  if (n.length < 3) throw new ClubError('note_needed');
  const end = new Date(now); end.setUTCFullYear(end.getUTCFullYear() + 1);
  return db.tx(async (t) => {
    await t.query(`INSERT INTO subscriptions (member_id, service, starts_on, ends_on, source) VALUES ($1, $2, $3, $4, 'staff')`, [memberId, service, day(now), day(end)]);
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, 'grant_service', $2, $3, $4)`, [staffId, memberId, service, n]);
    return { service, endsOn: day(end) };
  });
}

export async function myServices(db, memberId, now = new Date()) {
  return { boxOBooks: await hasService(db, memberId, 'box_o_books', now), bookJournal: await hasService(db, memberId, 'book_journal', now), yearlyPrice: 8 };
}

// ---------- Box-O-Books ----------

export async function boxListings(db, memberId) {
  const rows = await db.query(
    `SELECT l.id, l.title, l.description, l.book_count, l.created_at, l.member_id, ${who('m')} AS by,
            (SELECT count(*)::int FROM box_trades t WHERE t.listing_id = l.id AND t.status = 'offered') AS offers
     FROM box_listings l JOIN members m ON m.id = l.member_id WHERE l.status = 'open' ORDER BY l.created_at DESC LIMIT 100`);
  return rows.map((r) => ({ id: num(r.id), title: r.title, description: r.description, books: r.book_count, by: r.by, mine: num(r.member_id) === memberId, offers: r.offers, listedOn: day(r.created_at) }));
}

export async function listBox(db, memberId, { title, description, books }, now = new Date()) {
  await needService(db, memberId, 'box_o_books', now);
  const t = clean(title, 120), d = clean(description, 2000), n = Number(books);
  if (t.length < 3 || !d) throw new ClubError('too_short');
  if (!Number.isInteger(n) || n < 2 || n > 100) throw new ClubError('bad_amount');
  const r = one(await db.query(`INSERT INTO box_listings (member_id, title, description, book_count, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [memberId, t, d, n, now]));
  return { listingId: num(r.id) };
}

export async function offerBox(db, memberId, listingId, offer, now = new Date()) {
  await needService(db, memberId, 'box_o_books', now);
  const o = clean(offer, 2000);
  if (!o) throw new ClubError('too_short');
  const l = one(await db.query(`SELECT member_id, status FROM box_listings WHERE id = $1`, [listingId]));
  if (!l || l.status !== 'open') throw new ClubError('not_found', 404);
  if (num(l.member_id) === memberId) throw new ClubError('own_copy');
  try {
    const r = one(await db.query(`INSERT INTO box_trades (listing_id, owner_id, offerer_id, offer, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [listingId, l.member_id, memberId, o, now]));
    return { tradeId: num(r.id) };
  } catch (e) {
    if (String(e.message).includes('one_live_offer_per_member')) throw new ClubError('already_offered', 409);
    throw e;
  }
}

/** Trades I'm part of. Once both sides agree, each sees the other's mailing address. */
export async function myBoxTrades(db, memberId) {
  const rows = await db.query(
    `SELECT t.*, l.title, l.description, l.book_count, ${who('o')} AS owner_name, ${who('f')} AS offerer_name,
            a.line1, a.line2, a.city, a.state, a.zip, other.first_name || ' ' || other.last_name AS other_full
     FROM box_trades t JOIN box_listings l ON l.id = t.listing_id
     JOIN members o ON o.id = t.owner_id JOIN members f ON f.id = t.offerer_id
     JOIN members other ON other.id = CASE WHEN t.owner_id = $1 THEN t.offerer_id ELSE t.owner_id END
     LEFT JOIN member_addresses a ON a.member_id = other.id AND t.status IN ('accepted', 'complete')
     WHERE (t.owner_id = $1 OR t.offerer_id = $1) AND t.status IN ('offered', 'accepted', 'complete')
     ORDER BY t.created_at DESC LIMIT 100`, [memberId]);
  return rows.map((r) => {
    const owner = num(r.owner_id) === memberId;
    return {
      id: num(r.id), listingTitle: r.title, listingBooks: r.book_count, offer: r.offer, status: r.status, role: owner ? 'owner' : 'offerer',
      with: owner ? r.offerer_name : r.owner_name,
      iMailed: !!(owner ? r.owner_mailed_at : r.offerer_mailed_at), theyMailed: !!(owner ? r.offerer_mailed_at : r.owner_mailed_at),
      myRating: owner ? r.owner_rating : r.offerer_rating,
      shipTo: r.line1 ? { name: r.other_full, line1: r.line1, line2: r.line2, city: r.city, state: r.state, zip: r.zip } : null,
    };
  });
}

/** Move a trade along: accept, decline, withdraw, mailed, or leave feedback (which completes it once both have). */
export async function boxTradeStep(db, memberId, tradeId, step, { rating, feedback } = {}, now = new Date()) {
  return db.tx(async (t) => {
    const r = one(await t.query(`SELECT * FROM box_trades WHERE id = $1 FOR UPDATE`, [tradeId]));
    if (!r) throw new ClubError('not_found', 404);
    const owner = num(r.owner_id) === memberId;
    if (!owner && num(r.offerer_id) !== memberId) throw new ClubError('not_yours', 403);
    const set = (sql, v = []) => t.query(`UPDATE box_trades SET ${sql} WHERE id = $1`, [tradeId, ...v]);
    if (step === 'accept' || step === 'decline') {
      if (!owner || r.status !== 'offered') throw new ClubError('bad_status', 409);
      await set(`status = '${step === 'accept' ? 'accepted' : 'declined'}'`);
      if (step === 'accept') {
        await t.query(`UPDATE box_listings SET status = 'traded' WHERE id = $1`, [r.listing_id]);
        await t.query(`UPDATE box_trades SET status = 'declined' WHERE listing_id = $1 AND id <> $2 AND status = 'offered'`, [r.listing_id, tradeId]);
      }
    } else if (step === 'withdraw') {
      if (owner || r.status !== 'offered') throw new ClubError('bad_status', 409);
      await set(`status = 'withdrawn'`);
    } else if (step === 'mailed') {
      if (r.status !== 'accepted') throw new ClubError('bad_status', 409);
      await set(owner ? 'owner_mailed_at = $2' : 'offerer_mailed_at = $2', [now]);
    } else if (step === 'feedback') {
      const n = Number(rating);
      if (r.status !== 'accepted' || !Number.isInteger(n) || n < 1 || n > 5) throw new ClubError('bad_status', 409);
      if (!(owner ? r.offerer_mailed_at : r.owner_mailed_at)) throw new ClubError('not_mailed_yet', 409);
      await set(owner ? 'owner_rating = $2, owner_feedback = $3' : 'offerer_rating = $2, offerer_feedback = $3', [n, clean(feedback, 1000) || null]);
      const after = one(await t.query(`SELECT owner_rating, offerer_rating FROM box_trades WHERE id = $1`, [tradeId]));
      if (after.owner_rating && after.offerer_rating) await set(`status = 'complete'`);
    } else throw new ClubError('bad_request');
    return { ok: true };
  });
}

export async function withdrawListing(db, memberId, listingId) {
  const r = await db.query(`UPDATE box_listings SET status = 'withdrawn' WHERE id = $1 AND member_id = $2 AND status = 'open' RETURNING id`, [listingId, memberId]);
  if (!r.length) throw new ClubError('not_found', 404);
  await db.query(`UPDATE box_trades SET status = 'declined' WHERE listing_id = $1 AND status = 'offered'`, [listingId]);
  return { withdrawn: true };
}

// ---------- Book Journal ----------

export async function journal(db, memberId, now = new Date()) {
  await needService(db, memberId, 'book_journal', now);
  const rows = await db.query(`SELECT id, title, author, finished_on, rating, notes, location, lent_to, lent_on FROM journal_entries WHERE member_id = $1 ORDER BY finished_on DESC NULLS LAST, id DESC LIMIT 5000`, [memberId]);
  const year = String(now.getUTCFullYear());
  return {
    entries: rows.map((r) => ({ id: num(r.id), title: r.title, author: r.author, finishedOn: r.finished_on ? String(day(r.finished_on)) : null, rating: r.rating, notes: r.notes,
      location: r.location, lentTo: r.lent_to, lentOn: r.lent_on ? String(day(r.lent_on)) : null })),
    locations: [...new Set(rows.map((r) => r.location).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    lentOut: rows.filter((r) => r.lent_to).length,
    thisYear: rows.filter((r) => r.finished_on && day(r.finished_on).startsWith(year)).length,
  };
}

export async function addJournalEntry(db, memberId, e, lookup = {}, now = new Date()) {
  await needService(db, memberId, 'book_journal', now);
  let title = clean(e.title, 300), author = clean(e.author, 200) || null, workId = null;
  if (e.isbn) {
    workId = await ensureWork(db, e.isbn, lookup, now);
    const w = one(await db.query(`SELECT title, author FROM works WHERE id = $1`, [workId]));
    title = title || w.title; author = author || w.author;
  }
  if (!title) throw new ClubError('too_short');
  const rating = e.rating == null || e.rating === '' ? null : Number(e.rating);
  if (rating != null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new ClubError('bad_amount');
  const finished = e.finishedOn && /^\d{4}-\d{2}-\d{2}$/.test(e.finishedOn) ? e.finishedOn : null;
  const lentTo = clean(e.lentTo, 80) || null;
  const r = one(await db.query(`INSERT INTO journal_entries (member_id, work_id, title, author, finished_on, rating, notes, location, lent_to, lent_on, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [memberId, workId, title, author, finished, rating, clean(e.notes, 5000) || null, clean(e.location, 80) || null, lentTo, lentTo ? now : null, now]));
  return { entryId: num(r.id) };
}

/** Move a book to another spot in the house, lend it to someone, or mark it back home. Private to the member. */
export async function updateJournalEntry(db, memberId, id, patch = {}, now = new Date()) {
  await needService(db, memberId, 'book_journal', now);
  const sets = [], args = [id, memberId];
  if ('location' in patch) { args.push(clean(patch.location, 80) || null); sets.push(`location = $${args.length}`); }
  if ('lentTo' in patch) {
    const who = clean(patch.lentTo, 80) || null;
    args.push(who); sets.push(`lent_to = $${args.length}`);
    args.push(who ? now : null); sets.push(`lent_on = $${args.length}`);
  }
  if (!sets.length) throw new ClubError('bad_request');
  const r = await db.query(`UPDATE journal_entries SET ${sets.join(', ')} WHERE id = $1 AND member_id = $2 RETURNING id`, args);
  if (!r.length) throw new ClubError('not_found', 404);
  return { updated: true };
}

export async function removeJournalEntry(db, memberId, id) {
  const r = await db.query(`DELETE FROM journal_entries WHERE id = $1 AND member_id = $2 RETURNING id`, [id, memberId]);
  if (!r.length) throw new ClubError('not_found', 404);
  return { removed: true };
}

// ---------- PBS Market ----------

// Market orders are paid from PBS Money, and the 50¢ Kiosk fee isn't charged on PBS Money (Liese, Dec 17).
const FEE = 0;

export async function marketItems(db) {
  const rows = await db.query(`SELECT id, isbn, title, author, kind, price_cents, stock, blurb FROM market_items WHERE active AND stock > 0 ORDER BY kind, title LIMIT 200`);
  return { feeCents: FEE, items: rows.map((r) => ({ id: num(r.id), isbn: r.isbn, title: r.title, author: r.author, kind: r.kind, priceCents: r.price_cents, stock: r.stock, blurb: r.blurb })) };
}

/** Buy with PBS Money: price × quantity plus the flat Kiosk fee, in one transaction. */
export async function buyMarketItem(db, memberId, itemId, quantity = 1, now = new Date()) {
  const q = Number(quantity);
  if (!Number.isInteger(q) || q < 1 || q > 10) throw new ClubError('bad_amount');
  return db.tx(async (t) => {
    const m = one(await t.query(`SELECT id FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [memberId]));
    if (!m) throw new ClubError('not_a_member', 403);
    const item = one(await t.query(`SELECT id, price_cents, stock, active FROM market_items WHERE id = $1 FOR UPDATE`, [itemId]));
    if (!item || !item.active || item.stock < q) throw new ClubError('sold_out', 409);
    const total = item.price_cents * q + FEE;
    if ((await balances(t, memberId)).moneyCents < total) throw new ClubError('not_enough_money_market');
    const o = one(await t.query(`INSERT INTO market_orders (member_id, item_id, quantity, price_cents, fee_cents, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [memberId, itemId, q, item.price_cents, FEE, now]));
    await t.query(`UPDATE market_items SET stock = stock - $2 WHERE id = $1`, [itemId, q]);
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, market_order_id) VALUES ($1, 'money_cents', $2, 'market_purchase', $3)`, [memberId, -item.price_cents * q, o.id]);
    if (FEE) await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, market_order_id) VALUES ($1, 'money_cents', $2, 'kiosk_fee', $3)`, [memberId, -FEE, o.id]);
    return { orderId: num(o.id), totalCents: total };
  });
}

export async function myMarketOrders(db, memberId) {
  const rows = await db.query(`SELECT o.id, o.quantity, o.price_cents, o.fee_cents, o.status, o.created_at, o.shipped_at, o.carrier, o.tracking, i.title FROM market_orders o JOIN market_items i ON i.id = o.item_id WHERE o.member_id = $1 ORDER BY o.id DESC LIMIT 50`, [memberId]);
  return rows.map((r) => ({ id: num(r.id), title: r.title, quantity: r.quantity, totalCents: r.price_cents * r.quantity + r.fee_cents, status: r.status, orderedAt: iso(r.created_at), shippedAt: iso(r.shipped_at), carrier: r.carrier, tracking: r.tracking }));
}

/** Staff: add a Market item, mark an order shipped, or cancel it (refunding PBS Money). Logged. */
export async function addMarketItem(db, staffId, it, note) {
  const n = clean(note, 500);
  if (n.length < 3) throw new ClubError('note_needed');
  const isbn = it.isbn ? toIsbn13(it.isbn) : null;
  if (it.isbn && !isbn) throw new ClubError('bad_isbn');
  const price = Number(it.priceCents), stock = Number(it.stock);
  if (!['new', 'overstock', 'mab'].includes(it.kind) || !Number.isInteger(price) || price < 1 || !Number.isInteger(stock) || stock < 0) throw new ClubError('bad_amount');
  const title = clean(it.title, 300), author = clean(it.author, 200);
  if (!title || !author) throw new ClubError('too_short');
  return db.tx(async (t) => {
    const r = one(await t.query(`INSERT INTO market_items (isbn, title, author, kind, price_cents, stock, blurb) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [isbn, title, author, it.kind, price, stock, clean(it.blurb, 1000) || null]));
    await t.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, 'market_item', $2, $3)`, [staffId, `item ${r.id}: ${title}`, n]);
    return { itemId: num(r.id) };
  });
}

export async function marketQueue(db) {
  const rows = await db.query(
    `SELECT o.id, o.quantity, o.status, o.created_at, i.title, m.id AS member_id, m.first_name || ' ' || m.last_name AS name,
            a.line1, a.line2, a.city, a.state, a.zip
     FROM market_orders o JOIN market_items i ON i.id = o.item_id JOIN members m ON m.id = o.member_id
     LEFT JOIN member_addresses a ON a.member_id = m.id
     WHERE o.status = 'placed' ORDER BY o.id LIMIT 100`);
  return rows.map((r) => ({ id: num(r.id), title: r.title, quantity: r.quantity, memberId: num(r.member_id), name: r.name, orderedAt: iso(r.created_at),
    shipTo: r.line1 ? [r.name, r.line1, r.line2, `${r.city}, ${r.state} ${r.zip}`].filter(Boolean).join('\n') : null }));
}

const CARRIERS = ['USPS', 'UPS', 'FedEx', 'Other'];
/** Mark shipped (with the carrier and tracking number, emailed to the member) or cancel and refund. */
export async function settleMarketOrder(db, staffId, orderId, to, note, now = new Date(), { carrier = null, tracking = null } = {}) {
  const n = clean(note, 500);
  const how = carrier ? (CARRIERS.includes(carrier) ? carrier : null) : null;
  const trk = tracking ? clean(tracking, 60).replace(/[^A-Za-z0-9 -]/g, '') || null : null;
  if (carrier && !how) throw new ClubError('bad_request');
  if (n.length < 3) throw new ClubError('note_needed');
  if (!['shipped', 'canceled'].includes(to)) throw new ClubError('bad_status');
  return db.tx(async (t) => {
    const o = one(await t.query(`SELECT * FROM market_orders WHERE id = $1 FOR UPDATE`, [orderId]));
    if (!o || o.status !== 'placed') throw new ClubError('bad_status', 409);
    await t.query(`UPDATE market_orders SET status = $2, shipped_at = CASE WHEN $2 = 'shipped' THEN $3::timestamptz END,
                     carrier = CASE WHEN $2 = 'shipped' THEN $4 END, tracking = CASE WHEN $2 = 'shipped' THEN $5 END WHERE id = $1`, [orderId, to, now, how, trk]);
    if (to === 'shipped') {
      const item = one(await t.query(`SELECT title FROM market_items WHERE id = $1`, [o.item_id]));
      await t.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'market_shipped', $2)`,
        [o.member_id, JSON.stringify({ orderId, title: item?.title, quantity: o.quantity, carrier: how, tracking: trk })]);
    }
    if (to === 'canceled') {
      await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, market_order_id) VALUES ($1, 'money_cents', $2, 'market_refund', $3)`, [o.member_id, o.price_cents * o.quantity + o.fee_cents, orderId]);
      await t.query(`UPDATE market_items SET stock = stock + $2 WHERE id = $1`, [o.item_id, o.quantity]);
    }
    await t.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, 'market_order', $2, $3, $4)`, [staffId, o.member_id, `order ${orderId} -> ${to}`, n]);
    return { status: to };
  });
}
