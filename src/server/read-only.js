// Read-only mode (launch list C18): during the move from the old site, or any emergency, members can
// browse and sign in but nothing changes. Turned on from the Staff Desk (a site_flags row) or, when the
// database itself is being worked on, with the Cloudflare variable READ_ONLY = "yes".
import { one } from './db.js';

// The only changes allowed while read-only: signing in and out, and staff turning it back off.
export const ALLOWED = new Set(['/api/sign-in/start', '/api/sign-in/password', '/api/sign-in/finish', '/api/sign-out', '/api/admin/read-only']);
export const DEFAULT_MESSAGE = 'We’re moving the club to its new home. You can look around and sign in, but swaps, posting and the Kiosk are paused for a little while. Everything will be just as you left it.';

export async function readOnlyState(db, env = {}) {
  if (env.READ_ONLY === 'yes') return { on: true, message: env.READ_ONLY_MESSAGE || DEFAULT_MESSAGE, byVariable: true };
  const f = one(await db.query(`SELECT note FROM site_flags WHERE name = 'read_only'`).catch(() => []));
  return f ? { on: true, message: f.note || DEFAULT_MESSAGE, byVariable: false } : { on: false };
}

export async function setReadOnly(db, staffId, on, message = null) {
  const note = message ? String(message).trim().slice(0, 300) : null;
  return db.tx(async (t) => {
    if (on) await t.query(`INSERT INTO site_flags (name, note) VALUES ('read_only', $1) ON CONFLICT (name) DO UPDATE SET note = EXCLUDED.note, set_at = now()`, [note]);
    else await t.query(`DELETE FROM site_flags WHERE name = 'read_only'`);
    await t.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, $2, 'site', $3)`, [staffId, on ? 'read_only_on' : 'read_only_off', note || (on ? 'Read-only mode on' : 'Read-only mode off')]);
    return { on: !!on };
  });
}
