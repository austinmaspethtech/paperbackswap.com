// Launch list C17: write an INVENTED export, in the CSV layout we guessed for Daniel's files
// (docs/import.md), at about the old club's size. Every person is "Sample", every email is
// @example.test and every address is on Sample Lane. Used by scripts/rehearse-import.mjs.
//   node scripts/make-fake-export.mjs /tmp/fake-export            full size
//   SCALE=0.1 node scripts/make-fake-export.mjs /tmp/fake-export  a tenth
// It also plants a few broken rows (bad ISBN, unknown member, duplicate email, wish with no date)
// so the rehearsal shows the skipped-rows report working.
import { mkdirSync, createWriteStream } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('Usage: node scripts/make-fake-export.mjs <folder>'); process.exit(1); }
mkdirSync(dir, { recursive: true });
const S = Number(process.env.SCALE || 1);
const N = {
  members: Math.round(100_000 * S), books: Math.round(558_000 * S), shelf: Math.round(600_000 * S),
  wishes: Math.round(800_000 * S), open: Math.round(20_000 * S), reviews: Math.round(200_000 * S),
};

// Deterministic pseudo-random numbers, so every run writes the same files.
let seed = 42; // mulberry32
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const skewed = (n) => 1 + Math.floor(rnd() ** 2 * n); // popular books get more copies and wishes

const SYL = ['ka', 'lo', 'mir', 'an', 'ten', 'ro', 'sa', 'vel', 'dor', 'in', 'ma', 'ris', 'tho', 'el', 'ber', 'co', 'na', 'wyn', 'ga', 'lin', 'pe', 'ost', 'ru', 'dal'];
const word = () => { const w = pick(SYL) + pick(SYL) + (rnd() < 0.4 ? pick(SYL) : ''); return w[0].toUpperCase() + w.slice(1); };
const isbnFor = (n) => { // valid ISBN-13 in the 979-8 range, made up
  const core = '9798' + String(n).padStart(8, '0');
  const sum = [...core].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
};
const day = (daysAgo) => new Date(Date.UTC(2026, 11, 1) - daysAgo * 864e5).toISOString().slice(0, 10);
const csv = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

async function write(name, header, count, row) {
  const out = createWriteStream(join(dir, `${name}.csv`));
  out.write(header.join(',') + '\n');
  for (let i = 1; i <= count; i++) {
    const r = row(i);
    if (r && !out.write(r.map(csv).join(',') + '\n')) await new Promise((ok) => out.once('drain', ok));
  }
  await new Promise((ok) => out.end(ok));
  console.log(`${name}.csv: ${count.toLocaleString()} rows`);
}

const STATES = ['GA', 'OH', 'ID', 'OK', 'CA', 'TX', 'NY', 'FL', 'WA', 'NC'];
await write('members', ['member_id', 'email', 'first_name', 'last_name', 'screen_name', 'join_date', 'status', 'password'], N.members + 1, (i) =>
  i > N.members ? [i, 'sample-1@example.test', 'Sample', 'Duplicate', '', day(5), 'active', ''] // planted: duplicate email
    : [i, `sample-${i}@example.test`, 'Sample', `Member ${i}`, rnd() < 0.7 ? `Sample${i}` : '', day(Math.floor(rnd() * 8000)), rnd() < 0.03 ? 'closed' : 'active', `legacyhash${i}`]);
await write('addresses', ['member_id', 'address1', 'address2', 'city', 'state', 'zip'], N.members, (i) =>
  [i, `${i} Sample Lane`, rnd() < 0.2 ? `Apt ${i % 90}` : '', 'Sampleton', pick(STATES), String(10000 + (i % 89999))]);
await write('memberships', ['member_id', 'membership_type', 'start_date', 'end_date'], N.members, (i) => {
  const r = rnd(); if (r < 0.4) return null; // A la Carte: no row
  const start = Math.floor(rnd() * 360);
  return [i, r < 0.75 ? 'Standard' : 'Limited', day(start), day(start - 365)];
});
await write('balances', ['member_id', 'book_credits', 'free_swaps', 'pbs_money'], N.members, (i) =>
  [i, Math.floor(rnd() ** 3 * 40), rnd() < 0.2 ? Math.floor(rnd() * 30) : 0, rnd() < 0.3 ? (Math.floor(rnd() * 5000) / 100).toFixed(2) : '0.00']);
await write('books', ['isbn', 'title', 'author', 'binding', 'genre'], N.books + 1, (i) =>
  i > N.books ? ['12345', 'Planted Bad ISBN', 'Sample Author', 'Paperback', 'Fiction'] // planted: bad ISBN
    : [isbnFor(i), `The ${word()} ${word()}${rnd() < 0.3 ? ' ' + word() : ''}`, `Sample ${word()} ${word()}`, pick(['Paperback', 'Paperback', 'Paperback', 'Hardcover', 'Audio CD']), pick(['Mystery', 'Romance', 'Fiction', 'History', 'Children'])]);
await write('bookshelf', ['member_id', 'isbn', 'condition', 'date_posted'], N.shelf + 1, (i) =>
  i > N.shelf ? [N.members + 999, isbnFor(1), '', day(1)] // planted: unknown member
    : [1 + Math.floor(rnd() * N.members), isbnFor(skewed(N.books)), rnd() < 0.1 ? 'Sample: cover creased' : '', day(Math.floor(rnd() * 900))]);
const seenWish = new Set();
await write('wishlist', ['member_id', 'isbn', 'date_added', 'on_hold', 'auto_request'], N.wishes + 1, (i) => {
  if (i > N.wishes) return [1, isbnFor(2), '', '0', '0']; // planted: no date added
  const m = 1 + Math.floor(rnd() * N.members), b = skewed(N.books);
  if (seenWish.has(m * 1e7 + b)) return null; seenWish.add(m * 1e7 + b);
  return [m, isbnFor(b), new Date(Date.UTC(2026, 10, 1) - Math.floor(rnd() * 3e10)).toISOString(), rnd() < 0.1 ? '1' : '0', rnd() < 0.05 ? '1' : '0'];
});
await write('requests', ['request_id', 'isbn', 'requester_id', 'sender_id', 'status', 'request_date', 'accept_date', 'mail_date', 'credits'], N.open, (i) => {
  const rq = 1 + Math.floor(rnd() * N.members); let sd = 1 + Math.floor(rnd() * N.members); if (sd === rq) sd = (sd % N.members) + 1;
  const st = pick(['Pending', 'Accepted', 'Mailed']);
  return [i, isbnFor(skewed(N.books)), rq, sd, st, day(10), st !== 'Pending' ? day(8) : '', st === 'Mailed' ? day(6) : '', 1];
});
await write('reviews', ['member_id', 'isbn', 'rating', 'review_text', 'review_date'], N.reviews, (i) =>
  [1 + Math.floor(rnd() * N.members), isbnFor(skewed(N.books)), 1 + Math.floor(rnd() * 5), rnd() < 0.5 ? `Sample review ${i}, "quoted", with a comma.` : '', day(Math.floor(rnd() * 3000))]);
console.log(`Invented export written to ${dir}`);
