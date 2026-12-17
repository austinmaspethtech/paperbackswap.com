// Club Wish List, Box-O-Books, Book Journal and PBS Market against in-memory Postgres. Sample data only.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as svc from '../src/server/services.js';
import { addWish } from '../src/server/club.js';

const T0 = new Date('2026-12-10T15:00:00Z');
let h;
beforeEach(async () => { h = await freshDb(); });
const err = (code) => expect.objectContaining({ code });
const staff = async () => { const s = await h.member('staff'); await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [s]); return s; };
const lookup = { fetch: async (url) => new Response(JSON.stringify(url.includes('search.json') ? { docs: [{ title: 'A Sample Unposted Book', author_name: ['Sample Writer'] }] } : {}), { status: 200 }) };

describe('Club Wish List', () => {
  it('lets members wish for a book nobody has posted, and lists the most wanted', async () => {
    const a = await h.member('a');
    const b = await h.member('b');
    const r = await svc.wishByIsbn(h.db, a, '9780306406157', lookup, T0);
    expect(r.place).toBe(1);
    await svc.wishByIsbn(h.db, b, '0306406152', lookup, T0); // same book by ISBN-10
    const { workId, isbn } = await h.work('Sample On A Shelf');
    await addWish(h.db, a, workId, T0);
    await h.post(b, isbn);
    const list = await svc.clubWishList(h.db);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ title: 'A Sample Unposted Book', wishers: 2 });
  });
});

describe('Box-O-Books', () => {
  it('needs the yearly service, trades a box for a box, shares addresses after yes, and completes with feedback', async () => {
    const s = await staff();
    const owner = await h.member('owner');
    const offerer = await h.member('offerer');
    const other = await h.member('other');
    await expect(svc.listBox(h.db, owner, { title: 'Sample cozy mysteries', description: 'Sample box', books: 10 }, T0)).rejects.toEqual(err('needs_box_o_books'));
    for (const m of [owner, offerer, other]) await svc.grantService(h.db, s, m, 'box_o_books', 'Sample: testing', T0);
    const { listingId } = await svc.listBox(h.db, owner, { title: 'Sample cozy mysteries', description: 'Ten paperbacks', books: 10 }, T0);
    await expect(svc.offerBox(h.db, owner, listingId, 'mine', T0)).rejects.toEqual(err('own_copy'));
    const { tradeId } = await svc.offerBox(h.db, offerer, listingId, 'Sample: eight thrillers', T0);
    const { tradeId: loser } = await svc.offerBox(h.db, other, listingId, 'Sample: westerns', T0);
    await expect(svc.offerBox(h.db, offerer, listingId, 'again', T0)).rejects.toEqual(err('already_offered'));
    expect((await svc.myBoxTrades(h.db, offerer))[0].shipTo).toBeNull();
    await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'GA', '30000')`, [owner]);
    await expect(svc.boxTradeStep(h.db, offerer, tradeId, 'accept')).rejects.toEqual(err('bad_status'));
    await svc.boxTradeStep(h.db, owner, tradeId, 'accept', {}, T0);
    expect((await svc.myBoxTrades(h.db, offerer))[0].shipTo).toMatchObject({ line1: '1 Sample Lane' });
    expect((await h.db.query(`SELECT status FROM box_trades WHERE id = $1`, [loser]))[0].status).toBe('declined');
    await expect(svc.boxTradeStep(h.db, owner, tradeId, 'feedback', { rating: 5 })).rejects.toEqual(err('not_mailed_yet'));
    await svc.boxTradeStep(h.db, owner, tradeId, 'mailed', {}, T0);
    await svc.boxTradeStep(h.db, offerer, tradeId, 'mailed', {}, T0);
    await svc.boxTradeStep(h.db, owner, tradeId, 'feedback', { rating: 5, feedback: 'Sample: lovely box' });
    await svc.boxTradeStep(h.db, offerer, tradeId, 'feedback', { rating: 4 });
    expect((await svc.myBoxTrades(h.db, owner))[0].status).toBe('complete');
    expect((await h.credits(owner)).credits).toBe(0); // no credits change hands
  });
});

describe('Book Journal', () => {
  it('keeps a private reading log for subscribers', async () => {
    const s = await staff();
    const m = await h.member('m');
    const other = await h.member('other');
    await expect(svc.journal(h.db, m, T0)).rejects.toEqual(err('needs_book_journal'));
    await svc.grantService(h.db, s, m, 'book_journal', 'Sample: testing', T0);
    await svc.addJournalEntry(h.db, m, { title: 'Sample Read', author: 'Sample Author', finishedOn: '2026-11-02', rating: 4, notes: 'Sample notes' }, {}, T0);
    const { entryId } = await svc.addJournalEntry(h.db, m, { isbn: '9780306406157' }, lookup, T0);
    await expect(svc.addJournalEntry(h.db, m, { title: 'x', rating: 9 }, {}, T0)).rejects.toEqual(err('bad_amount'));
    const j = await svc.journal(h.db, m, T0);
    expect(j.entries.map((e) => e.title)).toEqual(['Sample Read', 'A Sample Unposted Book']);
    expect(j.thisYear).toBe(1);
    await expect(svc.removeJournalEntry(h.db, other, entryId)).rejects.toEqual(err('not_found'));
    await svc.removeJournalEntry(h.db, m, entryId);
  });

  it('catalogues the books in the house: where each is kept and who has it', async () => {
    const s = await staff();
    const m = await h.member('m');
    const other = await h.member('other');
    await svc.grantService(h.db, s, m, 'book_journal', 'Sample: testing', T0);
    const { entryId } = await svc.addJournalEntry(h.db, m, { title: 'Sample Cookbook', location: 'Kitchen shelf' }, {}, T0);
    await svc.addJournalEntry(h.db, m, { title: 'Sample Novel', location: 'Den', lentTo: 'Sample Neighbor' }, {}, T0);
    let j = await svc.journal(h.db, m, T0);
    expect(j.locations).toEqual(['Den', 'Kitchen shelf']);
    expect(j.lentOut).toBe(1);
    await svc.updateJournalEntry(h.db, m, entryId, { location: 'Bedroom', lentTo: 'Sample Cousin' }, T0);
    j = await svc.journal(h.db, m, T0);
    expect(j.entries.find((e) => e.id === entryId)).toMatchObject({ location: 'Bedroom', lentTo: 'Sample Cousin', lentOn: '2026-12-10' });
    await svc.updateJournalEntry(h.db, m, entryId, { lentTo: '' }, T0); // back home
    expect((await svc.journal(h.db, m, T0)).lentOut).toBe(1);
    await expect(svc.updateJournalEntry(h.db, other, entryId, { location: 'x' }, T0)).rejects.toEqual(err('needs_book_journal'));
    await svc.grantService(h.db, s, other, 'book_journal', 'Sample: testing', T0);
    await expect(svc.updateJournalEntry(h.db, other, entryId, { location: 'x' }, T0)).rejects.toEqual(err('not_found'));
    await expect(svc.updateJournalEntry(h.db, m, entryId, {}, T0)).rejects.toEqual(err('bad_request'));
  });
});

describe('PBS Market', () => {
  it('sells with PBS Money (no Kiosk fee), tracks stock, and refunds a canceled order', async () => {
    const s = await staff();
    const m = await h.member('m', { moneyCents: 1000 });
    const { itemId } = await svc.addMarketItem(h.db, s, { title: 'Sample New Release', author: 'Sample Author', kind: 'new', priceCents: 399, stock: 2 }, 'Sample: stocking the Market');
    expect((await svc.marketItems(h.db)).items[0]).toMatchObject({ title: 'Sample New Release', priceCents: 399, stock: 2 });
    const { orderId, totalCents } = await svc.buyMarketItem(h.db, m, itemId, 2, T0);
    expect(totalCents).toBe(399 * 2);
    expect((await h.credits(m)).moneyCents).toBe(1000 - 798);
    expect((await svc.marketItems(h.db)).items).toHaveLength(0); // sold out
    await expect(svc.buyMarketItem(h.db, m, itemId, 1, T0)).rejects.toEqual(err('sold_out'));
    expect(await svc.marketQueue(h.db)).toHaveLength(1);
    await svc.settleMarketOrder(h.db, s, orderId, 'canceled', 'Sample: out of print');
    expect((await h.credits(m)).moneyCents).toBe(1000);
    expect((await svc.myMarketOrders(h.db, m))[0].status).toBe('canceled');
  });

  it('refuses a purchase the member can’t afford', async () => {
    const s = await staff();
    const m = await h.member('m', { moneyCents: 50 });
    const { itemId } = await svc.addMarketItem(h.db, s, { title: 'Sample MAB', author: 'Sample', kind: 'mab', priceCents: 99, stock: 5 }, 'Sample: MAB');
    await expect(svc.buyMarketItem(h.db, m, itemId, 1, T0)).rejects.toEqual(err('not_enough_money_market'));
  });
});
