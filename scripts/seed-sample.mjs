// Loads SAMPLE members and the sample catalog into the test database so the live test site can be
// tried end to end. Every person is invented, with a reserved example.test address and a made-up
// "Sample Lane" address. Safe to run again: anything already there is left alone.
// Must be switched off in CI before the real member export is imported.
import pg from 'pg';
import { books } from '../src/data/catalog.js';
import { fromPool } from '../src/server/db.js';
import { SAMPLE_MEMBERS, resetSampleSwaps } from '../src/server/sample-swaps.js';

const url = process.env.DATABASE_URL;
if (!url) { console.log('DATABASE_URL is not set; nothing to do.'); process.exit(0); }
const c = new pg.Client({ connectionString: url });
await c.connect();
const q = async (sql, v) => (await c.query(sql, v)).rows;

// Sample members have "been in the club" over a year, so their Helpful and Thank you marks count
// (only members 30+ days in count, docs/features/stamps-and-honor-roll.md). Runs every time; harmless.
const backdate = async () => q(`UPDATE members SET joined_on = LEAST(joined_on, current_date - 400) WHERE email LIKE '%@example.test'`);

// After scripts/remove-sample.mjs has run (before the real import), never load Sample data again.
const flagged = await c.query(`SELECT 1 FROM site_flags WHERE name = 'sample_removed'`).then((r) => r.rows.length > 0, () => false);
if (flagged) { console.log('Sample data was removed before the real import; not loading it.'); await c.end(); process.exit(0); }

const MEMBERS = SAMPLE_MEMBERS;
const FORMAT = { Paperback: 'paperback', Hardcover: 'hardcover', 'Audio CD': 'audio_cd' };

try {
  await c.query('BEGIN');
  const ids = {};
  let added = 0;
  for (const [i, m] of MEMBERS.entries()) {
    const found = await q(`SELECT id FROM members WHERE email = $1`, [m.email]);
    if (found.length) {
      ids[m.email] = found[0].id;
      if (m.staff) await q(`UPDATE members SET is_staff = true WHERE id = $1`, [found[0].id]);
    } else {
      const [row] = await q(`INSERT INTO members (email, first_name, last_name, nickname, is_staff) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [m.email, m.first, m.last, `Sample${m.first}`, !!m.staff]);
      ids[m.email] = row.id;
      if (m.level !== 'alacarte') await q(`INSERT INTO memberships (member_id, level, starts_on, ends_on) VALUES ($1, $2, current_date - 30, current_date + 335)`, [row.id, m.level]);
      for (const [kind, amt] of [['credit', m.credits], ['free_swap', m.freeSwaps], ['money_cents', m.moneyCents]]) {
        if (amt) await q(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, $2, $3, 'sample_opening_balance')`, [row.id, kind, amt]);
      }
      added++;
    }
    await q(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (member_id) DO NOTHING`,
      [ids[m.email], `${100 + i} Sample Lane`, m.city, m.state, '00000']);
  }

  let booksAdded = 0;
  const holders = [ids['sample-sender@example.test'], ids['sample-shelf@example.test']];
  for (const b of books) {
    if ((await q(`SELECT 1 FROM editions WHERE isbn = $1`, [b.isbns[0]])).length) continue;
    const [w] = await q(`INSERT INTO works (title, author, genre) VALUES ($1, $2, $3) RETURNING id`, [b.title, b.author, b.genre]);
    for (const isbn of b.isbns) await q(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [isbn, w.id, FORMAT[b.format] || 'other']);
    for (let i = 0; i < Math.min(b.copies, 2); i++) await q(`INSERT INTO posted_copies (member_id, isbn, condition_note) VALUES ($1, $2, 'Sample copy')`, [holders[i], b.isbns[0]]);
    booksAdded++;
  }

  // A starter topic so the forums aren't empty.
  if (!(await q(`SELECT 1 FROM forum_topics LIMIT 1`)).length) {
    const [f] = await q(`SELECT id FROM forums WHERE slug = 'hello'`);
    const [t] = await q(`INSERT INTO forum_topics (forum_id, member_id, title) VALUES ($1, $2, 'Sample: welcome to the test forums') RETURNING id`, [f.id, ids['sample-staff@example.test']]);
    await q(`INSERT INTO forum_posts (topic_id, member_id, body) VALUES ($1, $2, $3)`, [t.id, ids['sample-staff@example.test'], 'This is a Sample post on the test site. Say hello, try a reply, and tell us what feels off.']);
  }
  // Box-O-Books and Book Journal for every sample member, so testers can try them.
  for (const id of Object.values(ids)) {
    for (const service of ['box_o_books', 'book_journal']) {
      if (!(await q(`SELECT 1 FROM subscriptions WHERE member_id = $1 AND service = $2`, [id, service])).length) {
        await q(`INSERT INTO subscriptions (member_id, service, starts_on, ends_on, source) VALUES ($1, $2, current_date - 1, current_date + 364, 'sample')`, [id, service]);
      }
    }
  }
  if (!(await q(`SELECT 1 FROM box_listings LIMIT 1`)).length) {
    await q(`INSERT INTO box_listings (member_id, title, description, book_count) VALUES ($1, 'Sample: cozy mysteries', 'Sample box: ten cozy mystery paperbacks, good condition.', 10)`, [ids['sample-shelf@example.test']]);
  }
  if (!(await q(`SELECT 1 FROM market_items LIMIT 1`)).length) {
    for (const [title, author, kind, price, stock, blurb] of [
      ['Sample: The Lighthouse Keeper’s Daughter', 'Sample Author', 'new', 1299, 5, 'Sample new hardcover.'],
      ['Sample: Garden Year', 'Sample Author', 'overstock', 499, 12, 'Sample publisher overstock, brand new.'],
      ['Sample: A Thank-You Book', 'Sample Author', 'mab', 199, 20, 'Sample Member Appreciation Book.'],
    ]) await q(`INSERT INTO market_items (title, author, kind, price_cents, stock, blurb) VALUES ($1, $2, $3, $4, $5, $6)`, [title, author, kind, price, stock, blurb]);
  }
  if (!(await q(`SELECT 1 FROM causes LIMIT 1`)).length) {
    for (const [slug, name, description] of [
      ['sample-schools', 'Sample: School libraries', 'Sample cause. Book Credits go to school librarians who request books for their shelves.'],
      ['sample-military', 'Sample: Books for the military', 'Sample cause. Books mailed to service members overseas.'],
      ['sample-in-memory', 'Sample: In Memory', 'Sample cause. Give in memory of a reader you miss.'],
      ['sample-friends', 'Sample: Friends of PBS', 'Sample cause. Helps members who are going through a hard time keep swapping.'],
    ]) await q(`INSERT INTO causes (slug, name, description) VALUES ($1, $2, $3)`, [slug, name, description]);
  }
  // Books for Kids: two Sample schools so the page has somewhere to send books.
  if (!(await q(`SELECT 1 FROM kids_schools LIMIT 1`)).length) {
    await q(`INSERT INTO kids_schools (name, city, state, ages, why, ship_to, status, decided_at, target_cents) VALUES
      ('Sample Elementary School', 'Macon', 'GA', 'K-5', 'Sample nomination: the library shelves are half empty.', 'Sample Elementary Library\nAttn: Sample Librarian\n100 Sample Lane\nMacon, GA 00000', 'approved', now(), 25000),
      ('Sample Middle School', 'Tulsa', 'OK', 'Grades 6-8', 'Sample nomination: a new reading room with no books yet.', 'Sample Middle School\nAttn: Sample Teacher\n200 Sample Lane\nTulsa, OK 00000', 'approved', now(), 40000)`);
  }
  await q(`UPDATE kids_schools SET target_cents = 25000 WHERE target_cents IS NULL AND name LIKE 'Sample%'`);
  // Nicknames are sign-in names now (Dec 16), so Sample ones follow the nickname rules: "SampleRosa", not "Rosa (Sample)".
  await q(`UPDATE members SET nickname = 'Sample' || first_name WHERE email LIKE 'sample-%@example.test' AND nickname = first_name || ' (Sample)'`);
  // Sample nicknames so the Honor Roll has someone on it once they mail books.
  await q(`UPDATE members SET nickname = 'SampleSam', honor_roll = true WHERE email = 'sample-sender@example.test' AND nickname IS NULL`);
  await q(`UPDATE members SET nickname = 'SampleShelby', honor_roll = true WHERE email = 'sample-shelf@example.test' AND nickname IS NULL`);
  await backdate();
  await c.query('COMMIT');
  console.log(`Sample data: ${added} new members, ${booksAdded} new books.`);
  // Sample swaps in every state, made once (staff can replay them from the Staff Desk). Not on every
  // deploy, so a tester's afternoon isn't undone by a push.
  const done = await c.query(`SELECT 1 FROM site_flags WHERE name = 'sample_swaps_v3'`).then((r) => r.rows.length > 0);
  if (!done) {
    const pool = new pg.Pool({ connectionString: url, max: 1 });
    try {
      const out = await resetSampleSwaps(fromPool(pool));
      if (out.reset) await c.query(`INSERT INTO site_flags (name, note) VALUES ('sample_swaps_v3', 'scripts/seed-sample.mjs') ON CONFLICT DO NOTHING`);
      console.log('Sample swaps:', JSON.stringify(out.made || out));
    } finally { await pool.end(); }
  }
} catch (e) {
  await c.query('ROLLBACK');
  console.error(e.message);
  process.exit(1);
} finally {
  await c.end();
}
