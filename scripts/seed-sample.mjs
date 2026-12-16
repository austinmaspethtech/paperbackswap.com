// Loads SAMPLE members and the sample catalog into the test database so the live test site can be
// tried end to end. Every person is invented, with a reserved example.test address. Runs once (skips
// if the sample members exist). Must be switched off in CI before Len's real export is imported.
import pg from 'pg';
import { books } from '../src/data/catalog.js';

const url = process.env.DATABASE_URL;
if (!url) { console.log('DATABASE_URL is not set; nothing to do.'); process.exit(0); }
const c = new pg.Client({ connectionString: url });
await c.connect();
const q = async (sql, v) => (await c.query(sql, v)).rows;

if ((await q(`SELECT 1 FROM members WHERE email = 'sample-reader@example.test'`)).length) {
  console.log('Sample data already loaded.');
  await c.end();
  process.exit(0);
}

const FORMAT = { Paperback: 'paperback', Hardcover: 'hardcover', 'Audio CD': 'audio_cd' };
try {
  await c.query('BEGIN');
  const member = async (email, first, last, level, { credits = 0, freeSwaps = 0, moneyCents = 0 } = {}) => {
    const [m] = await q(`INSERT INTO members (email, first_name, last_name, nickname) VALUES ($1, $2, $3, $4) RETURNING id`, [email, first, last, `${first} (Sample)`]);
    await q(`INSERT INTO memberships (member_id, level, starts_on, ends_on) VALUES ($1, $2, current_date - 30, current_date + 335)`, [m.id, level]);
    for (const [kind, amt] of [['credit', credits], ['free_swap', freeSwaps], ['money_cents', moneyCents]]) {
      if (amt) await q(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, $2, $3, 'sample_opening_balance')`, [m.id, kind, amt]);
    }
    return m.id;
  };
  await member('sample-reader@example.test', 'Rosa', 'Reader', 'standard', { credits: 5, moneyCents: 300 });
  await member('sample-limited@example.test', 'Lee', 'Limited', 'limited', { credits: 3, freeSwaps: 30, moneyCents: 99 });
  const holders = [
    await member('sample-sender@example.test', 'Sam', 'Sender', 'standard', { credits: 2 }),
    await member('sample-shelf@example.test', 'Shelby', 'Shelf', 'standard', { credits: 1 }),
  ];
  for (const b of books) {
    const [w] = await q(`INSERT INTO works (title, author, genre) VALUES ($1, $2, $3) RETURNING id`, [b.title, b.author, b.genre]);
    for (const isbn of b.isbns) await q(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [isbn, w.id, FORMAT[b.format] || 'other']);
    for (let i = 0; i < Math.min(b.copies, 2); i++) await q(`INSERT INTO posted_copies (member_id, isbn, condition_note) VALUES ($1, $2, 'Sample copy')`, [holders[i], b.isbns[0]]);
  }
  await c.query('COMMIT');
  console.log(`Loaded 4 sample members and ${books.length} sample books.`);
} catch (e) {
  await c.query('ROLLBACK');
  console.error(e.message);
  process.exit(1);
} finally {
  await c.end();
}
