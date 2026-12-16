// Import the old PaperBackSwap export (CSV files) into the new database.
//
//   DATABASE_URL=... node scripts/import-legacy.mjs ./export-folder            rehearsal: changes nothing
//   DATABASE_URL=... node scripts/import-legacy.mjs ./export-folder --commit   the real import
//
// The folder holds any of: members.csv, addresses.csv, memberships.csv, balances.csv, books.csv,
// bookshelf.csv, wishlist.csv, requests.csv, reviews.csv. See docs/import.md.
// Never commit the export to the repo or put it in chat: it holds real member data.
// Run it against a fresh database (not the test site's, which holds Sample data).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { fromPool } from '../src/server/db.js';
import { parseCsv, importAll } from '../src/server/importer.js';

const [dir, flag] = process.argv.slice(2);
if (!dir) { console.error('Usage: node scripts/import-legacy.mjs <folder> [--commit]'); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL first.'); process.exit(1); }

const files = {};
for (const name of ['members', 'addresses', 'memberships', 'balances', 'books', 'bookshelf', 'wishlist', 'requests', 'reviews']) {
  const p = join(dir, `${name}.csv`);
  if (existsSync(p)) { files[name] = parseCsv(readFileSync(p, 'utf8')); console.log(`${name}.csv: ${files[name].length} rows`); }
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = fromPool(pool);
const sample = await db.query(`SELECT count(*)::int AS n FROM members WHERE email LIKE '%@example.test'`);
if (sample[0].n > 0 && flag === '--commit') {
  console.error('This database has Sample members in it. Import into a fresh database, not the test site.');
  process.exit(1);
}
const report = await importAll(db, files, { dryRun: flag !== '--commit' });
await pool.end();

const out = join(dir, `import-report-${Date.now()}.json`);
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.counts, null, 2));
console.log(`Balances checked: ${report.reconciliation.checked}, differences: ${report.reconciliation.differences.length}`);
console.log(report.dryRun ? 'Rehearsal only: nothing was saved.' : 'Imported and saved.');
console.log(`Full report (with skipped rows): ${out}`);
process.exit(report.ok ? 0 : 2);
