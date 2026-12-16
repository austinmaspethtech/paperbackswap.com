// Launch list C19: clear all Sample data before the real import. Run once, by hand, against the
// database the import will go into:
//   DATABASE_URL=... node scripts/remove-sample.mjs          shows what would be cleared
//   DATABASE_URL=... node scripts/remove-sample.mjs --yes    clears it and switches the sample loader off
// It refuses if any member isn't a Sample tester (@example.test), so real members are never touched.
// Afterwards, also delete the "Load sample data" step in .github/workflows/ci.yml (the loader would
// refuse anyway).
import pg from 'pg';
import { fromPool } from '../src/server/db.js';
import { sampleReport, removeSample } from '../src/server/sample-removal.js';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL first.'); process.exit(1); }
const pool = new pg.Pool({ connectionString: url, max: 1 });
const db = fromPool(pool);
try {
  const r = await sampleReport(db);
  if (r.alreadyRemoved) { console.log('Sample data was already removed. Nothing to do.'); process.exit(0); }
  console.log(`Members: ${r.members} (${r.nonSampleMembers} not Sample)`);
  for (const [t, n] of Object.entries(r.tables)) if (n) console.log(`  ${t}: ${n} rows`);
  if (r.nonSampleMembers) { console.error('Refusing: some members are not Sample testers. Nothing was changed.'); process.exit(1); }
  if (!process.argv.includes('--yes')) { console.log('\nDry run. Add --yes to clear these tables.'); process.exit(0); }
  const out = await removeSample(db, { note: 'scripts/remove-sample.mjs' });
  console.log(out.removed ? 'Sample data removed. The sample loader is now switched off.' : `Not removed: ${out.reason}`);
} finally {
  await pool.end();
}
