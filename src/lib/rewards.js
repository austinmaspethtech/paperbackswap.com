// Stamps, the Book Passport, standing in the club, the Honor Roll and spotlights, as pure rules. The server counts what
// members have done (src/server/rewards.js) and these functions decide what it earns.
// See docs/features/stamps-and-honor-roll.md.
import { NEW_MEMBER_BONUS } from './rules.js';
//
// The ground rules, so nothing here can leak credits or money:
// - Stamps, the Book Passport and standing are recognition only. They have no cash value, can't be bought,
//   traded or spent, and nothing is stored: they're counted fresh from what members did,
//   so a post or review that staff hide stops counting straight away.
// - Mailing counts only when the other member marks the book received.
// - "Helpful" and "Thank you" marks count only from established members (in the club 30+ days
//   with at least one finished swap), never from yourself.
// - The only Book Credits handed out are the Welcome Credits (after 10 books are posted) and
//   Member of the Week (a staff pick). Both go through the ledger once, with a reason.

/** Who may give a mark that counts toward someone else's Stamps. */
export const ESTABLISHED = { daysInClub: 30, finishedSwaps: 1 };

/** A review long enough to count toward Stamps (about two sentences). */
export const MEANINGFUL_REVIEW_CHARS = 150;
/** Forum posts count toward Stamps only if they're at least this long, and only 3 a day. */
export const COUNTED_POST_CHARS = 20;
export const COUNTED_POSTS_PER_DAY = 3;

/** Member of the Week: 1 Book Credit, given once per week, only when staff choose the member. */
export const MEMBER_OF_WEEK_CREDITS = 1;

/**
 * Every Stamp. `stat` is the count it reads, `at` the number needed.
 * Grouped so the Stamps page can show them in sections.
 */
export const STAMPS = [
  // Mailing: counted only when the book arrives.
  { id: 'mailed_1', group: 'Mailing books', name: 'First Book Mailed', stat: 'mailed', at: 1, says: 'Mail your first book and have it arrive.' },
  { id: 'mailed_10', group: 'Mailing books', name: 'Ten Books Passed On', stat: 'mailed', at: 10, says: '10 books mailed and received.' },
  { id: 'mailed_50', group: 'Mailing books', name: 'Fifty Books Passed On', stat: 'mailed', at: 50, says: '50 books mailed and received.' },
  { id: 'mailed_100', group: 'Mailing books', name: 'The Hundred Club', stat: 'mailed', at: 100, says: '100 books mailed and received.' },
  { id: 'mailed_500', group: 'Mailing books', name: 'Five Hundred Club', stat: 'mailed', at: 500, says: '500 books mailed and received.' },
  { id: 'mailed_1000', group: 'Mailing books', name: 'Thousand Book Club', stat: 'mailed', at: 1000, says: '1,000 books mailed and received.' },
  // Receiving and the Wish List.
  { id: 'received_1', group: 'Reading', name: 'First Book Received', stat: 'received', at: 1, says: 'Receive your first book from a member.' },
  { id: 'received_25', group: 'Reading', name: 'Well Read', stat: 'received', at: 25, says: '25 books received from members.' },
  { id: 'received_100', group: 'Reading', name: 'Bottomless Nightstand', stat: 'received', at: 100, says: '100 books received from members.' },
  { id: 'wish_granted_1', group: 'Reading', name: 'Wish Granted', stat: 'wishesGranted', at: 1, says: 'A book from your Wish List arrives.' },
  { id: 'wish_granted_25', group: 'Reading', name: 'Patient Reader', stat: 'wishesGranted', at: 25, says: '25 Wish List books received.' },
  // Reviews.
  { id: 'review_1', group: 'Reviews', name: 'First Review', stat: 'reviews', at: 1, says: `Write a review of ${MEANINGFUL_REVIEW_CHARS} characters or more.` },
  { id: 'review_10', group: 'Reviews', name: 'Reviewer', stat: 'reviews', at: 10, says: '10 reviews, each a few sentences long.' },
  { id: 'review_50', group: 'Reviews', name: 'Critic’s Corner', stat: 'reviews', at: 50, says: '50 reviews, each a few sentences long.' },
  { id: 'helpful_10', group: 'Reviews', name: 'Helpful Reviewer', stat: 'helpful', at: 10, says: 'Members mark your reviews helpful 10 times.' },
  { id: 'helpful_100', group: 'Reviews', name: 'Trusted Reviewer', stat: 'helpful', at: 100, says: 'Members mark your reviews helpful 100 times.' },
  // Forums.
  { id: 'hello', group: 'Forums', name: 'Said Hello', stat: 'saidHello', at: 1, says: 'Introduce yourself in the Say hello forum.' },
  { id: 'posts_50', group: 'Forums', name: 'Front Porch Regular', stat: 'posts', at: 50, says: `50 forum posts (counting up to ${COUNTED_POSTS_PER_DAY} a day).` },
  { id: 'thanks_10', group: 'Forums', name: 'Good Neighbor', stat: 'thanks', at: 10, says: 'Members thank you for your forum posts 10 times.' },
  { id: 'thanks_100', group: 'Forums', name: 'Pillar of the Club', stat: 'thanks', at: 100, says: 'Members thank you for your forum posts 100 times.' },
  // The club.
  { id: 'giving', group: 'The club', name: 'Giving Heart', stat: 'gifts', at: 1, says: 'Give credits or PBS Money to a cause.' },
  { id: 'welcome_back', group: 'The club', name: 'Welcome Back', stat: 'welcomedBack', at: 1, says: 'A member from the old site who signed in to the new one.' },
  { id: 'member_week', group: 'The club', name: 'Member of the Week', stat: 'memberOfWeek', at: 1, says: 'Chosen by the PaperBackSwap team.' },
  { id: 'years_1', group: 'The club', name: 'One Year in the Club', stat: 'years', at: 1, says: 'A member for a year.' },
  { id: 'years_5', group: 'The club', name: 'Five Years in the Club', stat: 'years', at: 5, says: 'A member for 5 years.' },
  { id: 'years_10', group: 'The club', name: 'Ten Years in the Club', stat: 'years', at: 10, says: 'A member for 10 years.' },
  { id: 'years_20', group: 'The club', name: 'Twenty Years in the Club', stat: 'years', at: 20, says: 'A member for 20 years.' },
  // Special deliveries (Liese's review, Dec 16): the swaps that mean the most to someone.
  { id: 'top_wished_1', group: 'Special deliveries', name: 'Most Wanted', stat: 'topWished', at: 1, says: 'Mail a book from the club’s 10 most-wished, and have it arrive.' },
  { id: 'top_wished_5', group: 'Special deliveries', name: 'Super Swapper', stat: 'topWished', at: 5, says: 'Mail 5 books from the club’s 10 most-wished, each one received.' },
  { id: 'long_wish_1', group: 'Special deliveries', name: 'Long-Awaited Wish', stat: 'longWishes', at: 1, says: 'Mail a book someone had waited a year or more for.' },
  { id: 'long_wish_5', group: 'Special deliveries', name: 'Keeper of Wishes', stat: 'longWishes', at: 5, says: 'Mail 5 books that someone had waited a year or more for.' },
  { id: 'unique_wish_1', group: 'Special deliveries', name: 'Unique Wish', stat: 'uniqueWishes', at: 1, says: 'Mail a book only one or two members were wishing for, and have it arrive.' },
  { id: 'unique_wish_10', group: 'Special deliveries', name: 'Finder of Rare Wishes', stat: 'uniqueWishes', at: 10, says: 'Fill 10 Unique Wishes. The Library Sale Helper shows which books they are.' },
  { id: 'first_post', group: 'Special deliveries', name: 'First Post', stat: 'firstPosts', at: 1, says: 'Be the first member ever to post a book on the new site, then mail it.' },
  { id: 'great_job_10', group: 'Special deliveries', name: 'Beautifully Wrapped', stat: 'greatJob', at: 10, says: '10 members said you did an extra great job with their book.' },
  { id: 'kudos_10', group: 'The club', name: 'Tip of the Hat', stat: 'kudos', at: 10, says: '10 established members tipped their hat to you.' },
  // Across the map (Liese, Dec 16): members loved sending a book to every state, and getting one from each.
  { id: 'states_sent_10', group: 'Across the map', name: 'Ten States Reached', stat: 'statesSent', at: 10, says: 'Books you mailed have arrived in 10 different states.' },
  { id: 'states_sent_25', group: 'Across the map', name: 'Halfway Across the Map', stat: 'statesSent', at: 25, says: 'Books you mailed have arrived in 25 states.' },
  { id: 'states_sent_50', group: 'Across the map', name: 'Coast to Coast', stat: 'statesSent', at: 50, says: 'Books you mailed have arrived in all 50 states.' },
  { id: 'states_got_10', group: 'Across the map', name: 'Mail from Ten States', stat: 'statesReceived', at: 10, says: 'Books have come to you from 10 different states.' },
  { id: 'states_got_25', group: 'Across the map', name: 'Twenty-Five States Sent Your Way', stat: 'statesReceived', at: 25, says: 'Books have come to you from 25 states.' },
  { id: 'states_got_50', group: 'Across the map', name: 'From Every State', stat: 'statesReceived', at: 50, says: 'Books have come to you from all 50 states.' },
  { id: 'states_beyond_1', group: 'Across the map', name: 'Beyond the Fifty', stat: 'statesBeyond', at: 1, says: 'Send a book to, or get one from, Washington, D.C., a U.S. territory or a military APO/FPO address.' },
  { id: 'haul_1', group: 'The club', name: 'Mailbox Day', stat: 'hauls', at: 1, says: 'Share a Mailbox Day haul or a book video the team shows.' },
];

/** Where each group of Stamps is "issued" in the Book Passport, like the ports in a real passport. */
export const PLACES = {
  'Mailing books': { place: 'Post Office', shape: 'round', ink: 'blue' },
  'Reading': { place: 'Reading Room', shape: 'rect', ink: 'green' },
  'Reviews': { place: 'Review Desk', shape: 'oval', ink: 'red' },
  'Forums': { place: 'Front Porch', shape: 'rect', ink: 'blue' },
  'The club': { place: 'Club House', shape: 'round', ink: 'red' },
  'Special deliveries': { place: 'Rare Books Room', shape: 'oval', ink: 'green' },
  'Across the map': { place: 'Map Room', shape: 'rect', ink: 'red' },
};

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Stamps earned for a set of counts, and the next one in each line still to earn. */
export function stampsFor(stats = {}) {
  const earned = [];
  const next = [];
  const seen = new Set();
  for (const s of STAMPS) {
    if (n(stats[s.stat]) >= s.at) earned.push(s);
    else if (!seen.has(s.stat)) { seen.add(s.stat); next.push({ ...s, have: n(stats[s.stat]), toGo: s.at - n(stats[s.stat]) }); }
  }
  return { earned, next };
}

/** The Book Passport: six Stamps to a page. */
export const PASSPORT = { perPage: 6 };
export function passportFor(stampCount) {
  const c = Math.max(0, n(stampCount));
  return { stamps: c, pages: Math.max(1, Math.ceil(c / PASSPORT.perPage)), of: STAMPS.length };
}

/**
 * Standing in the club, earned from finished swaps and from appreciation: how many different established
 * members thanked you (an "extra great job", a tip of the hat, a helpful review mark, a thank-you on a post).
 * Counting people, not clicks, so one friend can't lift anyone; and swaps keep it tied to real mailing.
 */
export const STANDING = [
  { id: 'member', name: 'Member', swaps: 0, people: 0, years: 0 },
  { id: 'friend', name: 'Friend of the Club', swaps: 5, people: 3, years: 0 },
  { id: 'trusted', name: 'Trusted Member', swaps: 25, people: 10, years: 0 },
  { id: 'senior', name: 'Senior Member', swaps: 100, people: 30, years: 1 },
  { id: 'distinguished', name: 'Distinguished Member', swaps: 300, people: 75, years: 3 },
];
export function standingFor({ swaps = 0, people = 0, years = 0 } = {}) {
  let cur = STANDING[0];
  for (const s of STANDING) if (n(swaps) >= s.swaps && n(people) >= s.people && n(years) >= s.years) cur = s;
  const i = STANDING.indexOf(cur);
  const next = STANDING[i + 1] || null;
  return {
    id: cur.id, name: cur.name, level: i,
    next: next && { name: next.name, swaps: Math.max(0, next.swaps - n(swaps)), people: Math.max(0, next.people - n(people)), years: Math.max(0, next.years - n(years)) },
  };
}
/** The thank-you Book Credit for top standing: staff give it, once a member a year, at most this many a month. */
export const STANDING_THANKS = { credits: 1, minLevel: 'distinguished', perMonth: 10 };
/** A long-time member on the mug list: years in the club (staff can turn the list on and off). */
export const MUG = { years: 10 };

/**
 * How Member of the Week suggestions are ranked for staff (never shown to members as a score).
 * Mailing weighs most: it's what keeps books moving.
 */
export function weekActivity({ mailed = 0, received = 0, reviews = 0, helpful = 0, thanks = 0 } = {}) {
  return 5 * n(mailed) + 2 * n(received) + 3 * n(reviews) + n(helpful) + n(thanks);
}

/** A short line for Member of the Week naming what they actually did this past week (never "0 books"). */
export function weekLine({ mailed = 0, received = 0, reviews = 0, helpful = 0, thanks = 0 } = {}) {
  const parts = [];
  const add = (x, one, many) => { if (n(x) > 0) parts.push(`${n(x)} ${n(x) === 1 ? one : many}`); };
  add(mailed, 'book mailed', 'books mailed');
  add(reviews, 'review written', 'reviews written');
  add(helpful, 'review marked helpful', 'reviews marked helpful');
  add(thanks, 'forum thank-you', 'forum thank-yous');
  add(received, 'book received', 'books received');
  if (!parts.length) return '';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `This past week: ${list}.`;
}

/** Whole years between two dates (joined, today). */
export function yearsBetween(joined, now = new Date()) {
  if (!joined) return 0;
  const j = new Date(joined);
  let y = now.getUTCFullYear() - j.getUTCFullYear();
  if (now.getUTCMonth() < j.getUTCMonth() || (now.getUTCMonth() === j.getUTCMonth() && now.getUTCDate() < j.getUTCDate())) y--;
  return Math.max(0, y);
}

// ---------- Spotlight periods (US Eastern isn't needed: the club runs on calendar days in UTC) ----------

const day = (d) => d.toISOString().slice(0, 10);
/** Monday of the week containing `now`, as YYYY-MM-DD. */
export function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return day(new Date(d.getTime() - dow * 864e5));
}
export const monthStart = (now = new Date()) => day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
export const dayStart = (now = new Date()) => day(now);

/** The spotlights and the period each one covers. */
export const SPOTLIGHTS = {
  member_week: { name: 'Member of the Week', period: weekStart },
  book_day: { name: 'Book of the Day', period: dayStart },
  book_week: { name: 'Book of the Week', period: weekStart },
  book_month: { name: 'Book of the Month', period: monthStart },
  topic_week: { name: 'Hot Topic', period: weekStart },
  review_week: { name: 'Review of the Week', period: weekStart },
};

/** A steady daily pick from a list: the same book all day, a different one tomorrow. */
export function dailyPick(list, now = new Date()) {
  if (!list.length) return null;
  const d = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 864e5);
  return list[((d * 7919) % list.length + list.length) % list.length];
}

// ---------- Welcome Credits (the new-member bonus, reworked Dec 16) ----------

/**
 * A new member's Welcome Credits are set aside when they join and shown on their Member Card.
 * They're added to the balance once the member has shown they're a real, mailing member:
 * 10 books posted, and a first book mailed that the other member marked received
 * (not "with a problem"), sent to an established member at a different address.
 */
export const WELCOME = { credits: NEW_MEMBER_BONUS.credits, freeSwaps: NEW_MEMBER_BONUS.freeSwaps, postAtLeast: NEW_MEMBER_BONUS.postAtLeast, requesterDaysInClub: 30 };

/** Which Welcome Credit steps are done. Pure: the server fills in the facts. */
export function welcomeSteps({ eligible, given, posted = 0, firstMailedOk = false } = {}) {
  if (!eligible) return { eligible: false };
  const steps = [
    { id: 'post', text: `Post ${WELCOME.postAtLeast} books to your Bookshelf`, done: n(posted) >= WELCOME.postAtLeast, have: Math.min(n(posted), WELCOME.postAtLeast), of: WELCOME.postAtLeast },
    ...(NEW_MEMBER_BONUS.afterFirstMailing ? [{ id: 'mail', text: 'Mail your first book, and have the member mark it received', done: !!firstMailedOk }] : []),
  ];
  return { eligible: true, given: !!given, credits: WELCOME.credits, freeSwaps: WELCOME.freeSwaps, steps, ready: !given && steps.every((s) => s.done) };
}
