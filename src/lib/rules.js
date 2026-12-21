// Club rules engine. Sources: club-rules.md, QUESTIONS.md answers (Nov 25), and the admin
// Help Center (FAQ 257 Swapping Deadlines, FAQ 242 Wish List line), read Dec 16, 2026.
// Anything still unsettled is marked TBC and shown on the site as "To be confirmed".

export const MEMBERSHIPS = {
  standard: { label: 'Standard', price: 25, wishLimit: 500, freeRequests: Infinity, seesCopyCounts: true, canPostInForums: true },
  limited: { label: 'Limited', price: 15, wishLimit: 200, freeRequests: 30, seesCopyCounts: false, canPostInForums: true },
  alacarte: { label: 'A la Carte', price: 0, wishLimit: 100, freeRequests: 0, seesCopyCounts: false, canPostInForums: false },
  guest: { label: 'Guest', price: 0, wishLimit: 100, freeRequests: 0, seesCopyCounts: false, canPostInForums: false },
};

export const PRICES = {
  swapFee: 0.99,
  postagePrintingFee: 0.55,
  credit: 5.0,
  creditBulk: 4.85, // each, when buying 3 or more
  creditBulkMin: 3,
  creditMonthlyMax: 30,
  boxOBooksYear: 8.0,
  bookJournalYear: 8.0,
  limitedToStandardUpgrade: 10.0,
  kioskFee: 0.5, // flat fee on each Kiosk purchase, including PBS Market (club-rules.md)
};

// Liese, Dec 17 (second email): a new request reaches the sender after an hour, so the requester can change their
// mind; a personal message about it skips the wait.
export const REQUEST_DELAY_MINUTES = 60;
// A book nobody marks received is lost, no credit, except in two cases where the system marks it received on the system
// action date (Liese, Dec 21): (1) the requester has not logged in within the 14 days before that date, or (2) USPS scanned
// the book delivered before that date (PBS Printable Postage; the scan arrives by the EasyPost tracker webhook). A member
// who disputes either is handled by staff, who can undo the auto-receive (Staff Desk, "Undo auto-received").
// The "please log in" and "Did it arrive?" emails (see MAILED_REMINDERS) are interchangeable and don't gate either case.
export const INACTIVE_REQUESTER = { noLoginDays: 14 };
// Switches for the two cases above. Change a value here and nothing else.
export const AUTO_RECEIVE = { whenInactive: true, whenDeliveredScan: true };

// Reminder emails to the requester about a mailed book. Days are counted like the lost-book rule: the day it was marked
// mailed is day 1 and a step goes out at the start (UTC) of its day, on the next daily run.
// Liese, Dec 20: the first goes at day 14 (sure); day 21 and day 25 are her best memory and she will confirm.
// This is the one place to change the schedule: edit the list and nothing else (a 4th entry needs a 4th kind in
// db/migrations and in email.js MAILED_REMINDER_KINDS). Each step is the "Did it arrive?" email, or, if the requester has
// not logged in for INACTIVE_REQUESTER.noLoginDays, the "Please log in" email instead.
export const MAILED_REMINDERS = { days: [14, 21, 25], confirmed: false };

// Instant (guaranteed) Credit: a sender who prints PBS Printable Postage and has the feature on is credited when the book
// is marked mailed, even if it is lost later. Only for senders with a good sending record. The numbers are the builder's
// guesses until Liese says what counts as good: docs/questions.md.
export const INSTANT_CREDIT = { minSends: 10, minGoodShare: 0.95 };
// Directed Delivery (Standard and Limited): the request goes to the closest, quickest-to-answer sender with the best record.
export const DIRECTED_DELIVERY = { levels: ['standard', 'limited'], poorShare: 0.8, poorMinSends: 5, zipBands: [10, 30, 100], answerHourBands: [24, 48], lookbackSends: 20 };

/** A sender's record from counts of their finished sends: good = arrived with no problem. */
export function sendingRecord({ sends = 0, good = 0 } = {}) {
  const share = sends > 0 ? good / sends : null;
  return { sends, good, share, goodRecord: sends >= INSTANT_CREDIT.minSends && share >= INSTANT_CREDIT.minGoodShare };
}

/** Distance between two ZIP codes, as a rough 0-999 number: the gap between their first three digits. ZIP3 numbers run
 *  roughly west to east, so this is an approximation until a ZIP-to-location table is added. A missing or military ZIP is far. */
export function zipGap(a, b) {
  const z = (v) => (/^\d{5}/.test(String(v ?? '')) ? Number(String(v).slice(0, 3)) : null);
  const x = z(a); const y = z(b);
  return x === null || y === null ? 999 : Math.abs(x - y);
}

/** Put copies in the order Directed Delivery tries them. Each candidate: { id, postedAt, zip, answerHours (or null), sends, good }.
 *  Poor-record senders go last; then nearer ZIP band, then quicker answers, then better record, then who posted first. */
export function rankSenders(candidates, requesterZip) {
  const band = (v, cuts) => { const i = cuts.findIndex((c) => v <= c); return i === -1 ? cuts.length : i; };
  const key = (c) => {
    const share = c.sends > 0 ? c.good / c.sends : 0.9; // no record yet: not poor, but behind a proven good record
    const poor = c.sends >= DIRECTED_DELIVERY.poorMinSends && share < DIRECTED_DELIVERY.poorShare;
    return [poor ? 1 : 0, band(zipGap(requesterZip, c.zip), DIRECTED_DELIVERY.zipBands), c.answerHours == null ? DIRECTED_DELIVERY.answerHourBands.length : band(c.answerHours, DIRECTED_DELIVERY.answerHourBands), -share];
  };
  return [...candidates].sort((a, b) => {
    const ka = key(a); const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return new Date(a.postedAt) - new Date(b.postedAt) || a.id - b.id;
  });
}

export const DEADLINES = {
  respondDays: 4, // sender has 4 full days to accept (FAQ 257)
  mailByDaysAfterAccept: 5,
  markMailedGraceDays: 2,
  wishOfferHours: 48,
  lostAfterDaysContiguous: 26,
  lostAfterDaysOutside: 35, // QUESTIONS.md #7 (sourced)
};

// Welcome Credits (the new-member bonus, reworked Dec 16): set aside at joining, added once the
// member has posted 10 books AND their first mailed book has arrived. Details: src/lib/rewards.js.
// Liese, Dec 17: 2 Welcome Credits once a new member has posted 10 books; each comes with a Free Swap,
// so the first two books cost nothing. No mailed-and-received book is needed first.
export const NEW_MEMBER_BONUS = { postAtLeast: 10, credits: 2, freeSwaps: 2, afterFirstMailing: false };

/** Credits a request costs: 1 per book, 2 for audiobooks on CD. */
export function creditsFor(book) {
  return book.format === 'Audio CD' ? 2 : 1;
}

/**
 * What it costs a member to order one book.
 * @returns {{allowed:boolean, reason?:string, credits:number, fee:number, usesFreeSwap:boolean}}
 */
export function requestCost(book, member) {
  const m = MEMBERSHIPS[member.membership];
  const credits = creditsFor(book);
  if (!m || member.membership === 'guest') return { allowed: false, reason: 'join', credits, fee: 0, usesFreeSwap: false };
  if (member.credits < credits) return { allowed: false, reason: 'credits', credits, fee: 0, usesFreeSwap: false };
  if (member.membership === 'standard') return { allowed: true, credits, fee: 0, usesFreeSwap: false };
  // Free Swaps are used automatically before PBS Money (QUESTIONS.md #3, sourced).
  if ((member.freeSwaps || 0) > 0) return { allowed: true, credits, fee: 0, usesFreeSwap: true };
  const fee = PRICES.swapFee;
  if ((member.pbsMoney || 0) < fee) return { allowed: false, reason: 'money', credits, fee, usesFreeSwap: false };
  return { allowed: true, credits, fee, usesFreeSwap: false };
}

/** Apply an order to a member, returning a new member object. */
export function applyRequest(book, member) {
  const c = requestCost(book, member);
  if (!c.allowed) throw new Error(`Request not allowed: ${c.reason}`);
  return {
    ...member,
    credits: member.credits - c.credits,
    freeSwaps: (member.freeSwaps || 0) - (c.usesFreeSwap ? 1 : 0),
    pbsMoney: Math.round(((member.pbsMoney || 0) - c.fee) * 100) / 100,
  };
}

/**
 * Wish List line: first come, first served by the date the wish was added (FAQ 242).
 * Wishes on hold (or hidden by Vacation Hold without auto-request) keep their date but
 * don't count toward anyone's place until they return. Ties break by wish id.
 */
export function wishQueue(wishes) {
  return wishes
    .filter((w) => !w.onHold && !(w.vacation && !w.autoRequest))
    .slice()
    .sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : 1));
}

/** 1-based place in line for a member's wish, or null if not active. */
export function placeInLine(wishes, wishId) {
  const i = wishQueue(wishes).findIndex((w) => w.id === wishId);
  return i === -1 ? null : i + 1;
}

/** Can the member add one more wish? */
export function canAddWish(count, membership) {
  return count < MEMBERSHIPS[membership].wishLimit;
}

/** Kiosk: price for buying n Book Credits. Returns null when not allowed. */
/** What one Book Credit counts for when given to a school (the credit price, $5.00). */
export const KIDS_CREDIT_CENTS = 500;

export function creditPrice(n, boughtThisMonth = 0) {
  if (!Number.isInteger(n) || n < 1) return null;
  if (n + boughtThisMonth > PRICES.creditMonthlyMax) return null;
  const each = n >= PRICES.creditBulkMin ? PRICES.creditBulk : PRICES.credit;
  return Math.round(n * each * 100) / 100;
}

/** Mailing timeline for an accepted request (dates as YYYY-MM-DD). */
export function mailingTimeline(requestedOn) {
  const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const acceptBy = add(requestedOn, DEADLINES.respondDays);
  return { acceptBy, mailByIfAcceptedToday: add(requestedOn, DEADLINES.mailByDaysAfterAccept), markMailedBy: add(requestedOn, DEADLINES.mailByDaysAfterAccept + DEADLINES.markMailedGraceDays) };
}

/** ISBN-10 / ISBN-13 check digit validation. */
export function isValidIsbn(raw) {
  const s = String(raw).replace(/[-\s]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s)) {
    const sum = [...s].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((t, d, i) => t + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
}

/** Friendly message for a typed ISBN, in the Librarian's voice. */
export function isbnMessage(raw) {
  const s = String(raw).replace(/[-\s]/g, '');
  if (!s) return 'Type the ISBN from the back cover or the copyright page.';
  if (!/^[\dXx]+$/.test(s)) return 'An ISBN is only numbers (and sometimes an X at the end).';
  if (s.length !== 10 && s.length !== 13) return `That one has ${s.length} digits; an ISBN has 10 or 13.`;
  if (!isValidIsbn(s)) return "That doesn't look quite right. Could one digit be off?";
  return null;
}

/**
 * Forgiving search across title, author, genre and ISBN (the preview's copy of the server search):
 * every typed word may be part of a word, in any order, and spaces don't matter ("mocking bird").
 */
export function searchBooks(list, q, filters = {}) {
  const text = String(q || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const words = text.split(' ').filter((w) => w.length > 1 || /\d/.test(w));
  const squashed = text.replace(/ /g, '');
  const digits = String(q || '').replace(/[-\s]/g, '').toLowerCase();
  return list.filter((b) => {
    if (filters.genre && b.genre !== filters.genre) return false;
    if (filters.format && b.format !== filters.format) return false;
    if (filters.available && !(b.copies > 0)) return false;
    if (!text) return true;
    if (/^\d{9,13}x?$/.test(digits)) return b.isbns.some((i) => i === digits);
    const hay = `${b.title} ${b.author} ${b.genre}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
    return (words.length && words.every((w) => hay.includes(w))) || hay.replace(/ /g, '').includes(squashed);
  });
}

/** Membership refunds (Liese, Dec 17): cancel within 7 days of paying; the share given back depends on
 *  how many Book Credits (requests) were used: none = all, one = half, two or more = nothing.
 *  The share applies to the yearly fee only, not the Kiosk fee. Staff can override with a note. */
export const MEMBERSHIP_REFUND = { windowDays: 7, shareByCreditsUsed: [1, 0.5, 0] };
export function membershipRefundShare(daysSincePaid, creditsUsed) {
  if (daysSincePaid > MEMBERSHIP_REFUND.windowDays) return 0;
  const i = Math.min(Math.max(0, creditsUsed), MEMBERSHIP_REFUND.shareByCreditsUsed.length - 1);
  return MEMBERSHIP_REFUND.shareByCreditsUsed[i];
}
