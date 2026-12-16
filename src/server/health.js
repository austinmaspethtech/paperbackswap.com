// Launch list C32: one health check the uptime monitor calls (.github/workflows/uptime.yml).
// Says whether the database answers, whether the 15-minute jobs are running (no email stuck in the
// outbox, no request left past its deadline) and whether last night's ledger check balanced.
// Public, but it shows no member data: only yes/no answers and counts.
export async function health(db, now = new Date()) {
  const t0 = Date.now();
  const out = { ok: true, checks: {} };
  try {
    await db.query('SELECT 1');
    out.checks.database = { ok: true, ms: Date.now() - t0 };
  } catch {
    return { ok: false, checks: { database: { ok: false } } };
  }
  const [stuck] = await db.query(`SELECT count(*)::int AS n FROM email_outbox WHERE status = 'pending' AND created_at < $1`, [new Date(now.getTime() - 60 * 60e3)]);
  out.checks.email = { ok: stuck.n === 0, stuckOverAnHour: stuck.n };
  const [late] = await db.query(`SELECT count(*)::int AS n FROM requests WHERE status = 'requested' AND requested_at < $1`, [new Date(now.getTime() - 6 * 864e5)]);
  out.checks.sweep = { ok: late.n === 0, requestsPastDeadline: late.n };
  const [lc] = await db.query(`SELECT ok, ran_at FROM ledger_checks ORDER BY ran_at DESC, id DESC LIMIT 1`);
  out.checks.ledger = lc ? { ok: lc.ok && now - new Date(lc.ran_at) < 2 * 864e5, lastRun: new Date(lc.ran_at).toISOString() } : { ok: true, lastRun: null };
  const [ro] = await db.query(`SELECT 1 FROM site_flags WHERE name = 'read_only'`);
  out.readOnly = !!ro;
  out.ok = Object.values(out.checks).every((c) => c.ok);
  return out;
}
