import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { sendEmail, outboxForStaff } from '../src/server/email.js';

let h;
beforeEach(async () => { h = await freshDb(); });

describe('Staff Desk email outbox', () => {
  it('never shows a sign-in, joining or reset code, even while the email is pending', async () => {
    const a = await h.member('a');
    await sendEmail(h.db, { memberId: a, template: 'sign_in_code', data: { code: '482913', minutes: 15 } });
    await sendEmail(h.db, { to: 'sample-new@example.test', template: 'join_code', data: { code: '731554' } });
    await sendEmail(h.db, { memberId: a, template: 'password_reset_code', data: { code: '905127' } });
    const rows = await outboxForStaff(h.db);
    expect(rows).toHaveLength(3);
    const all = JSON.stringify(rows);
    for (const code of ['482913', '731554', '905127']) expect(all).not.toContain(code);
    expect(rows.every((r) => r.status === 'pending')).toBe(true);
    expect(rows.map((r) => r.subject)).toContain('Your PaperBackSwap sign-in code');
  });

  it('hides codes in subjects saved by older code', async () => {
    const a = await h.member('a');
    await h.db.query(`INSERT INTO email_outbox (member_id, template, data, subject) VALUES ($1, 'sign_in_code', '{}', 'Your PaperBackSwap sign-in code: 329195')`, [a]);
    const [r] = await outboxForStaff(h.db);
    expect(r.subject).not.toContain('329195');
  });
});
