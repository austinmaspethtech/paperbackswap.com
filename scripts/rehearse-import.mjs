// Launch list C17: rehearse the whole import end to end on a fresh in-memory database, timed.
//   node scripts/make-fake-export.mjs /tmp/fake-export && node scripts/rehearse-import.mjs /tmp/fake-export
// Uses the same importer as scripts/import-legacy.mjs, with --commit semantics, then runs the nightly
// ledger check on the result. PGlite is single-threaded WebAssembly, so Neon is faster; treat the
// times as an upper bound. Nothing here touches a real database.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { freshDb } from '../tests/helpers/pgdb.js';
import { parseCsv, importAll } from '../src/server/importer.js';
import { ledgerCheck } from '../src/server/ledger-check.js';

const dir = process.argv[2];
if (!dir) { console.error('Usage: node scripts/rehearse-import.mjs <folder>'); process.exit(1); }
const t = () => performance.now();
const secs = (a) => `${((t() - a) / 1000).toFixed(1)}s`;

let t0 = t();
const files = {};
for (const name of ['members', 'addresses', 'memberships', 'balances', 'books', 'bookshelf', 'wishlist', 'requests', 'reviews']) {
  const p = join(dir, `${name}.csv`);
  if (existsSync(p)) files[name] = parseCsv(readFileSync(p, 'utf8'));
}
console.log(`Read CSV files in ${secs(t0)}`);

const h = await freshDb();
t0 = t();
const report = await importAll(h.db, files, { dryRun: false });
console.log(`Imported in ${secs(t0)}`);
console.log(report.counts);
const reasons = {};
for (const s of report.skipped) reasons[`${s.file}: ${s.why}`] = (reasons[`${s.file}: ${s.why}`] || 0) + 1;
console.log('Skipped rows (first 500, by reason):', reasons);
console.log(`Balances checked: ${report.reconciliation.checked.toLocaleString()}, differences: ${report.reconciliation.differences.length}`);

t0 = t();
const check = await ledgerCheck(h.db, new Date(), { notify: false });
console.log(`Ledger check in ${secs(t0)}: ${check.ok ? 'all balanced' : JSON.stringify(check.problems)}`, check.totals);
const [{ n }] = await h.db.query(`SELECT count(*)::int AS n FROM email_outbox`);
console.log(`Emails queued by the import: ${n} (must be 0)`);
const ok = report.ok && check.ok && n === 0;
console.log(ok ? '\nRehearsal passed.' : '\nRehearsal found problems.');
process.exit(ok ? 0 : 1);
