// Apply db/migrations/*.sql in order, once each, inside a transaction per file.
// Reads DATABASE_URL from the environment (a GitHub Actions secret or a Cloudflare variable). Never hard-code it.
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.log('DATABASE_URL is not set; nothing to do.'); process.exit(0); }

const dir = new URL('../db/migrations/', import.meta.url);
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(name)) { console.log(`skip ${name}`); continue; }
  const sql = readFileSync(new URL(name, dir), 'utf8');
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    await client.query('COMMIT');
    console.log(`applied ${name}`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(`failed ${name}: ${e.message}`);
    process.exit(1);
  }
}
await client.end();
