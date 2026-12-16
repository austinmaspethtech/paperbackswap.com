// Scale test: fill an in-memory Postgres (PGlite) with invented data at roughly the old club's size,
// then time the queries members and the sweep run most. Nothing here is real data.
//   node scripts/scale-test.mjs            (default: 1/4 size, a few minutes)
//   SCALE=1 node scripts/scale-test.mjs    (full size: ~558K books, ~100K members)
// PGlite is single-threaded WebAssembly, so a real Neon database is faster; what matters here is that
// every query stays index-backed and nothing grows with the size of the club.
import { freshDb } from '../tests/helpers/pgdb.js';
import { searchBooks } from '../src/server/search.js';
import { glance, bookStatus, availableCopies, sweep, requestCopy, addWish } from '../src/server/club.js';
import { myRequests, myWishes, myShelf } from '../src/server/member.js';
import { history } from '../src/server/account.js';
import { mailbox } from '../src/server/messages.js';

const S = Number(process.env.SCALE || 0.25);
const N = {
  works: Math.round(558_000 * S), members: Math.round(100_000 * S), copies: Math.round(600_000 * S),
  wishes: Math.round(800_000 * S), requests: Math.round(200_000 * S), messages: Math.round(100_000 * S),
};
const t = () => performance.now();
const log = (s) => console.log(s);

const h = await freshDb();
const db = h.db;
log(`Scale ${S}: ${Object.entries(N).map(([k, v]) => `${v.toLocaleString()} ${k}`).join(', ')}`);

let t0 = t();
// Invented titles and authors built from syllables (about 14,000 made-up words), so the catalog is about as
// varied as a real one and fuzzy search isn't flooded by a tiny vocabulary.
await db.query(`
  CREATE TEMP TABLE syl AS SELECT array['ka','lo','mir','an','ten','ro','sa','vel','dor','in','ma','ris','tho','el','ber','co','na','wyn',
    'ga','lin','pe','ost','ru','dal'] AS s`);
await db.query(`
  CREATE FUNCTION pg_temp.word(n bigint) RETURNS text LANGUAGE sql IMMUTABLE AS
    $$ SELECT s[1 + n % 24] || s[1 + (n / 24) % 24] || CASE WHEN n % 3 = 0 THEN s[1 + (n / 576) % 24] ELSE '' END FROM syl $$`);
await db.query(`
  INSERT INTO works (title, author, genre)
  SELECT initcap('the ' || pg_temp.word(i * 7919) || ' ' || pg_temp.word(i * 104729 + 3) || CASE WHEN i % 4 = 0 THEN ' ' || pg_temp.word(i * 31) ELSE '' END),
         initcap(pg_temp.word(i % 9000 * 13) || ' ' || pg_temp.word(i % 9000 * 7 + 1)),
         (array['Mystery','Romance','Fiction','History','Children'])[1 + i % 5]
  FROM generate_series(1::bigint, ${N.works}) i`);
await db.query(`INSERT INTO editions (isbn, work_id, format)
  SELECT '978' || lpad(id::text, 10, '0'), id, (CASE WHEN id % 10 = 0 THEN 'hardcover' WHEN id % 37 = 0 THEN 'audio_cd' ELSE 'paperback' END)::book_format FROM works`);
await db.query(`INSERT INTO members (email, first_name, last_name, nickname, vacation_hold)
  SELECT 'scale-' || i || '@example.test', 'Sample', 'Member ' || i, 'Scale' || i, i % 50 = 0 FROM generate_series(1, ${N.members}) i`);
await db.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on)
  SELECT id, (CASE WHEN id % 4 = 0 THEN 'limited' ELSE 'standard' END)::membership_level, '2026-01-01', '2027-12-31' FROM members WHERE id % 3 <> 0`);
await db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) SELECT id, 'credit', 1 + id % 9, 'opening_balance' FROM members`);
await db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) SELECT id, '1 Sample Lane', 'Sampleton', 'GA', '30000' FROM members`);
// Popular books get more copies and wishes (skewed toward low work ids).
await db.query(`INSERT INTO posted_copies (member_id, isbn, posted_at, removed_at)
  SELECT 1 + (i * 7919) % ${N.members}, '978' || lpad((1 + floor(power(random(), 2) * ${N.works}))::int::text, 10, '0'),
         now() - (i % 900) * interval '1 day', CASE WHEN i % 4 = 0 THEN now() - interval '1 day' END
  FROM generate_series(1::bigint, ${N.copies}) i`);
await db.query(`INSERT INTO wishes (member_id, work_id, added_at, on_hold)
  SELECT DISTINCT ON (m, w) m, w, now() - (i % 2000) * interval '1 hour', i % 11 = 0 FROM (
    SELECT i, 1 + (i::bigint * 104729) % ${N.members} AS m, (1 + floor(power(random(), 3) * ${N.works}))::int AS w FROM generate_series(1::bigint, ${N.wishes}) i) x
  ON CONFLICT DO NOTHING`);
// Finished swaps plus a slice still open. Copies are picked once each so the one-open-request rule holds.
await db.query(`INSERT INTO requests (copy_id, requester_id, sender_id, status, credits_held, requested_at, accepted_at, mail_by, mailed_at, closed_at)
  SELECT c.id, CASE WHEN 1 + (c.id * 31) % ${N.members} = c.member_id THEN 1 + (c.id * 31 + 1) % ${N.members} ELSE 1 + (c.id * 31) % ${N.members} END,
         c.member_id,
         (CASE WHEN c.id % 20 = 0 THEN 'requested' WHEN c.id % 20 = 1 THEN 'accepted' WHEN c.id % 20 = 2 THEN 'mailed' ELSE 'received' END)::request_status,
         1, now() - (c.id % 300) * interval '1 day', now() - (c.id % 300) * interval '1 day',
         (now() - (c.id % 300) * interval '1 day' + interval '5 days')::date,
         CASE WHEN c.id % 20 >= 2 THEN now() - (c.id % 300) * interval '1 day' + interval '2 days' END,
         CASE WHEN c.id % 20 >= 3 THEN now() - (c.id % 300) * interval '1 day' + interval '6 days' END
  FROM posted_copies c WHERE c.id <= ${N.requests}`);
await db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, request_id)
  SELECT requester_id, 'credit', -1, 'request_hold', id FROM requests`);
await db.query(`INSERT INTO messages (from_id, to_id, subject, body, created_at)
  SELECT 1 + i % ${N.members}, 1 + (i * 17) % ${N.members}, 'Sample', 'Sample message ' || i, now() - (i % 500) * interval '1 hour'
  FROM generate_series(1, ${N.messages}) i WHERE 1 + i % ${N.members} <> 1 + (i * 17) % ${N.members}`);
await db.query('ANALYZE');
log(`Loaded in ${((t() - t0) / 1000).toFixed(0)}s\n`);

// The busiest member: most requests as sender (worst case for their pages).
const [busy] = await db.query(`SELECT sender_id AS id FROM requests GROUP BY sender_id ORDER BY count(*) DESC LIMIT 1`);
const me = Number(busy.id);
const [popular] = await db.query(`SELECT work_id FROM wishes GROUP BY work_id ORDER BY count(*) DESC LIMIT 1`);
const isbnOf = (w) => '978' + String(w).padStart(10, '0');

if (process.env.EXPLAIN) { // print the plan of the first search query, to see why it's slow
  const q = db.query.bind(db); let shown = false;
  db.query = async (sql, params) => {
    if (!shown && /WITH cand/.test(sql)) { shown = true; for (const r of await q('EXPLAIN ANALYZE ' + sql, params)) console.log(r['QUERY PLAN']); }
    return q(sql, params);
  };
}
const results = [];
async function time(name, fn, limitMs) {
  await fn(); // warm
  const runs = [];
  for (let i = 0; i < 3; i++) { const s = t(); await fn(); runs.push(t() - s); }
  const ms = Math.min(...runs);
  results.push({ name, ms, limitMs });
  log(`${ms <= limitMs ? 'ok  ' : 'SLOW'} ${name.padEnd(42)} ${ms.toFixed(1).padStart(8)} ms  (limit ${limitMs})`);
}

const [sample] = await db.query(`SELECT lower(title) AS title, lower(split_part(author, ' ', 2)) AS surname FROM works WHERE id = 4242`);
const words = sample.title.split(' ');
const typo = words.slice(1).map((w) => w.slice(0, 2) + w.slice(3)).join(' ');
await time(`search a title "${words.slice(1).join(' ')}"`, () => searchBooks(db, words.slice(1).join(' ')), 1000);
await time(`search part of a title "${words[1].slice(0, 5)}"`, () => searchBooks(db, words[1].slice(0, 5)), 1000);
await time(`search with a typo "${typo}"`, () => searchBooks(db, typo), 1000);
await time(`search an author "${sample.surname}"`, () => searchBooks(db, sample.surname), 1000);
await time('search, available only', () => searchBooks(db, words.slice(1).join(' '), { available: true }), 1000);
const known = await h.work('Sample ISBN Lookup Book');
await time('search by ISBN', () => searchBooks(db, known.isbn), 100);
await time('at-a-glance strip (busiest member)', () => glance(db, me), 200);
await time('Library Card requests (busiest member)', () => myRequests(db, me), 300);
await time('Wish List (busiest member)', () => myWishes(db, me), 300);
await time('Bookshelf (busiest member)', () => myShelf(db, me), 300);
await time('History (busiest member)', () => history(db, me), 300);
await time('Messages inbox', () => mailbox(db, me), 200);
await time('book page, most-wished book', () => bookStatus(db, me, isbnOf(popular.work_id)), 200);
await time('available copies, most-wished book', () => availableCopies(db, Number(popular.work_id)), 100);
await time('add a wish', async () => { const w = 1 + Math.floor(Math.random() * N.works); await addWish(db, me, w).catch(() => {}); }, 200);
await time('order a copy', async () => {
  const [c] = await db.query(`SELECT c.id FROM posted_copies c JOIN members m ON m.id = c.member_id WHERE c.removed_at IS NULL AND c.member_id <> $1 AND NOT m.vacation_hold AND NOT m.shelf_hold
    AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.copy_id = c.id AND r.status IN ('requested','accepted','mailed')) LIMIT 1`, [me]);
  await requestCopy(db, 2, Number(c.id)).catch(() => {});
}, 300);
await time('15-minute sweep', () => sweep(db), 5000);

const slow = results.filter((r) => r.ms > r.limitMs);
log(slow.length ? `\n${slow.length} slow: ${slow.map((r) => r.name).join(', ')}` : '\nEverything within limits.');
process.exit(slow.length ? 1 : 0);
