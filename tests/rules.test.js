import { describe, it, expect } from 'vitest';
import {
  creditsFor, requestCost, applyRequest, wishQueue, placeInLine, canAddWish,
  creditPrice, mailingTimeline, isValidIsbn, isbnMessage, searchBooks, MEMBERSHIPS, PRICES, DEADLINES,
} from '../src/lib/rules.js';
import { books } from '../src/data/catalog.js';

const paperback = { format: 'Paperback' };
const audio = { format: 'Audio CD' };
const member = (o) => ({ membership: 'standard', credits: 5, freeSwaps: 0, pbsMoney: 0, ...o });

describe('credits', () => {
  it('a book costs 1 credit, an audio CD 2', () => {
    expect(creditsFor(paperback)).toBe(1);
    expect(creditsFor(audio)).toBe(2);
  });
  it('Standard members pay no Swap Fee', () => {
    expect(requestCost(paperback, member())).toMatchObject({ allowed: true, credits: 1, fee: 0 });
  });
  it('A la Carte pays the 99 cent Swap Fee from PBS Money', () => {
    expect(requestCost(paperback, member({ membership: 'alacarte', pbsMoney: 5 }))).toMatchObject({ allowed: true, fee: 0.99 });
  });
  it('Free Swaps are used automatically before PBS Money', () => {
    const c = requestCost(paperback, member({ membership: 'limited', freeSwaps: 2, pbsMoney: 5 }));
    expect(c).toMatchObject({ allowed: true, fee: 0, usesFreeSwap: true });
  });
  it('Limited with no Free Swaps left pays the fee', () => {
    expect(requestCost(paperback, member({ membership: 'limited', freeSwaps: 0, pbsMoney: 1 })).fee).toBe(0.99);
  });
  it('refuses when credits are short, including audio CDs', () => {
    expect(requestCost(audio, member({ credits: 1 }))).toMatchObject({ allowed: false, reason: 'credits' });
  });
  it('refuses A la Carte without enough PBS Money', () => {
    expect(requestCost(paperback, member({ membership: 'alacarte', pbsMoney: 0.5 }))).toMatchObject({ allowed: false, reason: 'money' });
  });
  it('guests cannot order', () => {
    expect(requestCost(paperback, member({ membership: 'guest' })).reason).toBe('join');
  });
  it('applyRequest takes the credit, Free Swap and fee', () => {
    expect(applyRequest(paperback, member({ credits: 3 })).credits).toBe(2);
    const m = applyRequest(paperback, member({ membership: 'limited', freeSwaps: 1 }));
    expect(m.freeSwaps).toBe(0);
    expect(applyRequest(paperback, member({ membership: 'alacarte', pbsMoney: 2 })).pbsMoney).toBe(1.01);
  });
  it('applyRequest throws when not allowed', () => {
    expect(() => applyRequest(paperback, member({ credits: 0 }))).toThrow();
  });
});

describe('Wish List line', () => {
  const w = (id, addedAt, o = {}) => ({ id, addedAt, ...o });
  it('is first come, first served by date', () => {
    const q = wishQueue([w('b', '2025-02-01'), w('a', '2024-01-01'), w('c', '2026-03-01')]);
    expect(q.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
  it('ties break by wish id', () => {
    expect(wishQueue([w('z', '2025-01-01'), w('y', '2025-01-01')]).map((x) => x.id)).toEqual(['y', 'z']);
  });
  it('holds and vacation (without auto-request) step out of line, then back in at their old place', () => {
    const list = [w('old', '2020-01-01', { onHold: true }), w('me', '2024-01-01')];
    expect(placeInLine(list, 'me')).toBe(1);
    list[0].onHold = false;
    expect(placeInLine(list, 'me')).toBe(2);
    expect(placeInLine([w('v', '2020-01-01', { vacation: true, autoRequest: true }), w('me', '2024-01-01')], 'me')).toBe(2);
    expect(placeInLine([w('v', '2020-01-01', { vacation: true }), w('me', '2024-01-01')], 'me')).toBe(1);
  });
  it('a held wish has no place in line', () => {
    expect(placeInLine([w('me', '2024-01-01', { onHold: true })], 'me')).toBeNull();
  });
  it('limits are 500 / 200 / 100', () => {
    expect(MEMBERSHIPS.standard.wishLimit).toBe(500);
    expect(MEMBERSHIPS.limited.wishLimit).toBe(200);
    expect(MEMBERSHIPS.alacarte.wishLimit).toBe(100);
    expect(canAddWish(199, 'limited')).toBe(true);
    expect(canAddWish(200, 'limited')).toBe(false);
  });
});

describe('prices and deadlines', () => {
  it('memberships are $25 and $15, fees 99 and 55 cents', () => {
    expect(MEMBERSHIPS.standard.price).toBe(25);
    expect(MEMBERSHIPS.limited.price).toBe(15);
    expect(PRICES.swapFee).toBe(0.99);
    expect(PRICES.postagePrintingFee).toBe(0.55);
  });
  it('credits cost $5, or $4.85 each for 3+, at most 30 a month', () => {
    expect(creditPrice(1)).toBe(5);
    expect(creditPrice(3)).toBe(14.55);
    expect(creditPrice(30)).toBe(145.5);
    expect(creditPrice(31)).toBeNull();
    expect(creditPrice(5, 28)).toBeNull();
    expect(creditPrice(0)).toBeNull();
  });
  it('mailing timeline follows the Help Center deadlines', () => {
    expect(DEADLINES.respondDays).toBe(4);
    expect(mailingTimeline('2026-12-16')).toEqual({ acceptBy: '2026-12-20', mailByIfAcceptedToday: '2026-12-21', markMailedBy: '2026-12-23' });
  });
});

describe('ISBNs and search', () => {
  it('validates ISBN-10 and ISBN-13 check digits', () => {
    expect(isValidIsbn('978-0-14-143951-8')).toBe(true);
    expect(isValidIsbn('0140449264')).toBe(true);
    expect(isValidIsbn('080442957X')).toBe(true);
    expect(isValidIsbn('9780141439519')).toBe(false);
  });
  it('every sample catalog ISBN passes its check digit', () => {
    for (const b of books) for (const i of b.isbns) expect(isValidIsbn(i), `${b.title} ${i}`).toBe(true);
  });
  it('gives kind messages for mistyped ISBNs', () => {
    expect(isbnMessage('12345')).toMatch(/5 digits/);
    expect(isbnMessage('9780141439519')).toMatch(/quite right/);
    expect(isbnMessage('abc')).toMatch(/only numbers/);
    expect(isbnMessage('9780141439518')).toBeNull();
  });
  it('searches title, author, genre and ISBN, and combines filters', () => {
    expect(searchBooks(books, 'stockett').length).toBe(2);
    expect(searchBooks(books, '978-0-14-143951-8')[0].slug).toBe('pride-and-prejudice');
    expect(searchBooks(books, 'theo')[0].isbns.length).toBe(3);
    expect(searchBooks(books, '', { genre: 'Classics' }).length).toBe(2);
    expect(searchBooks(books, '', { genre: 'Literary Fiction', available: true }).every((b) => b.copies > 0)).toBe(true);
    expect(searchBooks(books, 'zzzz')).toEqual([]);
    expect(searchBooks(books, 'to kill a mocking bird')[0].slug).toBe('to-kill-a-mockingbird');
    expect(searchBooks(books, 'kill mock')[0].slug).toBe('to-kill-a-mockingbird');
    expect(searchBooks(books, 'HOBB')[0].slug).toBe('the-hobbit');
  });
});
