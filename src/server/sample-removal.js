// Before the real import (launch list C19): clear every Sample member, book, post, swap and email
// from the database in one go, and switch off the sample loader for good.
// Run with scripts/remove-sample.mjs. It refuses if any member isn't a Sample tester, so it can never
// clear real members.

// Kept: the migration record, the forum list (club structure, not sample content), saved book
// details (public catalog data, looked up again as needed) and the flags themselves.
export const KEEP = new Set(['schema_migrations', 'forums', 'book_metadata', 'site_flags']);
const SAMPLE_EMAIL = /@example\.(test|invalid)$/i;

export async function sampleReport(db) {
  const tables = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`)).map((r) => r.tablename);
  const counts = {};
  for (const t of tables) if (!KEEP.has(t)) counts[t] = Number((await db.query(`SELECT count(*)::int AS n FROM "${t}"`))[0].n);
  const members = await db.query(`SELECT email FROM members`);
  const real = members.filter((m) => !SAMPLE_EMAIL.test(m.email)).length;
  const [flag] = await db.query(`SELECT set_at FROM site_flags WHERE name = 'sample_removed'`);
  return { tables: counts, members: members.length, nonSampleMembers: real, alreadyRemoved: !!flag };
}

export async function removeSample(db, { note = null } = {}) {
  const r = await sampleReport(db);
  if (r.alreadyRemoved) return { removed: false, reason: 'already_removed' };
  if (r.nonSampleMembers > 0) return { removed: false, reason: 'real_members_present', count: r.nonSampleMembers };
  const tables = Object.keys(r.tables);
  await db.tx(async (t) => {
    await t.query(`TRUNCATE ${tables.map((n) => `"${n}"`).join(', ')} RESTART IDENTITY CASCADE`);
    await t.query(`INSERT INTO site_flags (name, note) VALUES ('sample_removed', $1)`, [note]);
  });
  return { removed: true, cleared: r.tables };
}

export async function sampleRemoved(db) {
  const [f] = await db.query(`SELECT 1 FROM site_flags WHERE name = 'sample_removed'`).catch(() => []);
  return !!f;
}
