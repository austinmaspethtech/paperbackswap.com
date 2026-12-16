// Apply db/migrations/*.sql in order, once each, inside a transaction per file.
// Reads DATABASE_URL from the environment (a GitHub Actions secret or a Cloudflare variable). Never hard-code it.
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { createHash } from 'node:crypto';

const url = process.env.DATABASE_URL;
if (!url) { console.log('DATABASE_URL is not set; nothing to do.'); process.exit(0); }

const dir = new URL('../db/migrations/', import.meta.url);
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
await client.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS sha256 text');
const rows = (await client.query('SELECT name, sha256 FROM schema_migrations')).rows;
const done = new Set(rows.map((r) => r.name));
const sums = new Map(rows.map((r) => [r.name, r.sha256]));
const sha = (t) => createHash('sha256').update(t).digest('hex');
const changed = [];
for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  const sql = readFileSync(new URL(name, dir), 'utf8');
  if (done.has(name)) {
    // A migration edited after it ran here is never run again: say so loudly, so the change goes in a new file.
    if (!sums.get(name)) await client.query('UPDATE schema_migrations SET sha256 = $2 WHERE name = $1', [name, sha(sql)]);
    else if (sums.get(name) !== sha(sql)) changed.push(name);
    console.log(`skip ${name}`);
    continue;
  }
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (name, sha256) VALUES ($1, $2)', [name, sha(sql)]);
    await client.query('COMMIT');
    console.log(`applied ${name}`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(`failed ${name}: ${e.message}`);
    process.exit(1);
  }
}
await client.end();
if (changed.length) {
  console.error(`These migrations changed after this database applied them, so their changes are NOT here: ${changed.join(', ')}. Put the changes in a new migration file.`);
  process.exit(1);
}
