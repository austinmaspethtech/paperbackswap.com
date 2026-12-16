// A fresh in-memory Postgres (PGlite) with every migration applied, plus Sample data helpers.
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { readdirSync, readFileSync } from 'node:fs';
import { fromPglite } from '../../src/server/db.js';

const dir = new URL('../../db/migrations/', import.meta.url);

export async function freshDb() {
  const pg = await PGlite.create({ extensions: { citext, pg_trgm } });
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(readFileSync(new URL(f, dir), 'utf8'));
  const db = fromPglite(pg);
  let isbnSeq = 0;
  const h = {
    db,
    async member(name, { credits = 0, freeSwaps = 0, moneyCents = 0, level = 'standard', vacation = false } = {}) {
      const [m] = await db.query(`INSERT INTO members (email, first_name, last_name, vacation_hold) VALUES ($1, 'Sample', $2, $3) RETURNING id`, [`sample-${name}@example.test`, name, vacation]);
      const id = Number(m.id);
      if (level !== 'alacarte') await db.query(`INSERT INTO memberships (member_id, level, starts_on, ends_on) VALUES ($1, $2, '2026-01-01', '2027-12-31')`, [id, level]);
      for (const [kind, amt] of [['credit', credits], ['free_swap', freeSwaps], ['money_cents', moneyCents]]) {
        if (amt) await db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, $2, $3, 'opening_balance')`, [id, kind, amt]);
      }
      return id;
    },
    async work(title = 'Sample Book', format = 'paperback', author = 'Sample Author') {
      const [w] = await db.query(`INSERT INTO works (title, author) VALUES ($1, $2) RETURNING id`, [title, author]);
      const core = '979' + String(++isbnSeq).padStart(9, '0'); // 979-0 range: never a real book here
      const sum = [...core].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
      const isbn = core + ((10 - (sum % 10)) % 10);
      await db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, $3)`, [isbn, w.id, format]);
      return { workId: Number(w.id), isbn };
    },
    async post(memberId, isbn, at = new Date('2026-12-01T12:00:00Z')) {
      const [c] = await db.query(`INSERT INTO posted_copies (member_id, isbn, posted_at) VALUES ($1, $2, $3) RETURNING id`, [memberId, isbn, at]);
      return Number(c.id);
    },
    async credits(memberId) {
      const [b] = await db.query(`SELECT credits, free_swaps, money_cents FROM member_balances WHERE member_id = $1`, [memberId]);
      return { credits: Number(b.credits), freeSwaps: Number(b.free_swaps), moneyCents: Number(b.money_cents) };
    },
    async lastMail(memberId, template) {
      const [r] = await db.query(`SELECT data FROM email_outbox WHERE member_id = $1 AND template = $2 ORDER BY id DESC LIMIT 1`, [memberId, template]);
      return r ? (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) : null;
    },
  };
  return h;
}
