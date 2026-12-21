// Email for the whole club. ONE way in for every part of the site:
//
//   import { sendEmail } from './email.js';
//   await sendEmail(db, { memberId, template: 'welcome' });             // to a member
//   await sendEmail(db, { to: 'friend@…', template: 'gift_certificate', data: {...} }); // to a non-member
//
// sendEmail only queues the email in email_outbox (inside the caller's transaction, if `db` is one).
// deliverOutbox() then renders and sends it through Postmark, or holds it in test mode. Older code
// that inserts into email_outbox directly works the same way.
//
// Test mode (until Austin approves launch): with no POSTMARK_SERVER_TOKEN nothing leaves the server;
// with a token, only addresses in EMAIL_TEST_ALLOW are really emailed. @example.test is never emailed.

import { one, num, ClubError } from './db.js';
import { TEMPLATES, CATEGORY, CHOICES, renderEmail } from './email-templates.js';
import { postmark, postmarkMode, testAllowList } from './providers.js';
import { MEMBERSHIPS, MAILED_REMINDERS, INACTIVE_REQUESTER } from '../lib/rules.js';

export const DEFAULT_SITE = 'https://paperbackswap-com.paperbackswap.workers.dev';
export const siteOf = (env = {}) => (env.SITE_URL || DEFAULT_SITE).replace(/\/$/, '');

/** Queue one email. Returns the outbox id. */
export async function sendEmail(db, { memberId = null, to = null, template, data = {} }) {
  if (!TEMPLATES[template]) throw new Error(`unknown email template ${template}`);
  if (!memberId && !to && data?.to) to = String(data.to).toLowerCase(); // older callers put the address in data.to
  if (!memberId && !to) throw new Error('sendEmail needs memberId or to');
  const r = one(await db.query(`INSERT INTO email_outbox (member_id, to_email, template, data) VALUES ($1, $2, $3, $4) RETURNING id`,
    [memberId, to, template, JSON.stringify(data)]));
  return num(r.id);
}

/** The mailer object the sign-in code uses (auth.js). Mode stays 'test-outbox' until EMAIL_LIVE = 'yes'. */
export function mailerFor(db, env = {}) {
  return {
    mode: postmarkMode(env) === 'postmark-live' ? 'postmark' : 'test-outbox',
    send: ({ memberId, template, data }) => sendEmail(db, { memberId, template, data }),
  };
}

const parse = (d) => (typeof d === 'string' ? JSON.parse(d) : d || {});
const nameOf = (p) => `coalesce(${p}.nickname, ${p}.first_name)`;

/** Looks up what a template needs to say (book titles, the other member, receipts). */
async function details(db, row, data) {
  const x = {};
  if (data.requestId) {
    x.r = one(await db.query(
      `SELECT r.id, r.status, r.mail_by AS "mailBy", r.mailed_at AS "mailedAt", r.tracking, w.title,
              r.requester_note AS "requesterNote", r.great_job AS "greatJob", r.mail_note AS "mailNote", r.arrived_late_at AS "arrivedLate",
              ${nameOf('rq')} AS requester, ${nameOf('sd')} AS sender,
              CASE WHEN ra.city IS NOT NULL THEN ra.city || ', ' || ra.state END AS "requesterPlace",
              CASE WHEN sa.city IS NOT NULL THEN sa.city || ', ' || sa.state END AS "senderPlace"
       FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
       JOIN members rq ON rq.id = r.requester_id JOIN members sd ON sd.id = r.sender_id
       LEFT JOIN member_addresses ra ON ra.member_id = r.requester_id LEFT JOIN member_addresses sa ON sa.member_id = r.sender_id
       WHERE r.id = $1`, [data.requestId]));
  }
  if (data.offerId) {
    x.offer = one(await db.query(
      `SELECT o.status, o.expires_at AS "expiresAt", w.title FROM wish_offers o JOIN posted_copies pc ON pc.id = o.copy_id
       JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id WHERE o.id = $1`, [data.offerId]));
  }
  if (data.messageId) {
    x.message = one(await db.query(`SELECT ${nameOf('m')} AS from, g.subject, (SELECT w.title FROM requests r JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id WHERE r.id = g.request_id) AS title FROM messages g JOIN members m ON m.id = g.from_id WHERE g.id = $1`, [data.messageId]));
  }
  if (data.paymentId) {
    x.payment = one(await db.query(`SELECT * FROM payments WHERE id = $1`, [data.paymentId]));
    if (x.payment) x.payment.details = parse(x.payment.details);
    if (x.payment?.item === 'gift') x.gift = one(await db.query(`SELECT * FROM gift_certificates WHERE payment_id = $1`, [data.paymentId]));
    x.giftCode = data.code;
  }
  if (data.giftId) x.gift = one(await db.query(`SELECT * FROM gift_certificates WHERE id = $1`, [data.giftId]));
  if (data.membershipId) {
    const m = one(await db.query(`SELECT level, ends_on FROM memberships WHERE id = $1`, [data.membershipId]));
    if (m) x.membership = { level: m.level, label: MEMBERSHIPS[m.level].label, endsOn: day(m.ends_on), priceCents: MEMBERSHIPS[m.level].price * 100 };
    x.parked = data.parked || 0;
  }
  if (data.labelId) {
    x.label = one(await db.query(
      `SELECT l.postage_cents, l.fee_cents, w.title FROM postage_labels l JOIN requests r ON r.id = l.request_id JOIN posted_copies pc ON pc.id = r.copy_id
       JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id WHERE l.id = $1`, [data.labelId]));
  }
  if (row.first_name) x.firstName = row.first_name;
  return x;
}
const day = (d) => (d ? (typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10)) : null);

/** Renders an outbox row without sending it (Staff Desk preview, tests). */
export async function renderRow(db, row, env = {}) {
  const data = parse(row.data);
  const t = TEMPLATES[row.template]?.({ x: await details(db, row, data), data });
  if (!t) return null;
  const site = siteOf(env);
  const col = CATEGORY[row.template];
  const unsubscribeUrl = col && row.email_token ? `${site}/email/?u=${row.email_token}&c=${col}` : null;
  const oneClickUrl = col && row.email_token ? `${site}/api/email/unsubscribe?u=${row.email_token}&c=${col}` : null;
  const body = renderEmail(t, { site, unsubscribeUrl, choicesUrl: `${site}/email/`, test: postmarkMode(env) !== 'postmark-live' });
  return { subject: t.subject, ...body, oneClickUrl, category: col || 'essential' };
}

/**
 * Sends (or holds) everything pending in the outbox. Safe to run from several places at once.
 * Returns counts by outcome.
 */
export async function deliverOutbox(db, { env = {}, fetch: fetchFn = globalThis.fetch, limit = 50 } = {}) {
  const pm = postmark(env, fetchFn);
  const allow = testAllowList(env);
  const out = { sent: 0, held: 0, skipped: 0, blocked: 0, failed: 0 };
  const rows = await db.query(
    `SELECT o.*, m.email AS member_email, m.first_name, m.status AS member_status, m.email_token,
            m.offer_email, m.swap_email, m.reminder_email, m.message_email, m.digest_email
     FROM email_outbox o LEFT JOIN members m ON m.id = o.member_id
     WHERE o.status = 'pending' ORDER BY o.id LIMIT $1`, [limit]);
  for (const row of rows) {
    const data = parse(row.data);
    const to = String(row.to_email || data.to || data.replyTo || row.member_email || '').toLowerCase();
    const mark = async (status, reason = null, extra = {}) => {
      // Gift codes are only kept until the email has gone (or been held), then cut to the last 4.
      // Same for sign-in, joining and reset codes: nothing that opens an account stays readable here.
      const kept = { ...data };
      if (kept.code) kept.code = undefined;
      const claimed = await db.query(
        `UPDATE email_outbox SET status = $2, reason = $3, subject = coalesce($4, subject), provider_id = $5, sent_at = $6, attempts = attempts + 1, data = $7
         WHERE id = $1 AND status = 'pending' RETURNING id`,
        [row.id, status, reason, extra.subject ?? null, extra.providerId ?? null, status === 'sent' ? new Date() : null, JSON.stringify(kept)]);
      if (claimed.length) out[status === 'pending' ? 'failed' : status]++;
    };
    if (!to) { await mark('skipped', 'no address'); continue; }
    if (row.member_id && row.member_status !== 'active' && !['refund', 'receipt', 'account_closed', 'join_already_member'].includes(row.template)) { await mark('skipped', `member ${row.member_status}`); continue; }
    const col = CATEGORY[row.template];
    if (col && row.member_id && row[col] === false) { await mark('skipped', `turned off (${col})`); continue; }
    if (one(await db.query(`SELECT 1 FROM blocked_emails WHERE email = $1`, [to]))) { await mark('blocked', 'address on the blocked list'); continue; }
    let msg;
    try { msg = await renderRow(db, row, env); } catch (e) { console.error(e); await mark('failed', 'could not render'); continue; }
    if (!msg) { await mark('skipped', 'nothing to say any more'); continue; }
    if (to.endsWith('@example.test')) { await mark('held', 'Sample member: never emailed', { subject: msg.subject }); continue; }
    if (pm.mode === 'outbox') { await mark('held', 'test mode: Postmark not connected', { subject: msg.subject }); continue; }
    if (pm.mode === 'postmark-test' && !allow.has(to)) { await mark('held', 'test mode: address not on EMAIL_TEST_ALLOW', { subject: msg.subject }); continue; }
    try {
      const headers = msg.oneClickUrl ? [{ Name: 'List-Unsubscribe', Value: `<${msg.oneClickUrl}>` }, { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }] : [];
      const r = await pm.send({ to, subject: msg.subject, text: msg.text, html: msg.html, tag: row.template, headers });
      await mark('sent', null, { subject: msg.subject, providerId: r.id });
    } catch (e) {
      if (e.code === 406) { // Postmark: this address is inactive (bounced or complained before)
        await blockEmail(db, to, 'inactive', e.message);
        await mark('blocked', 'Postmark says the address is inactive', { subject: msg.subject });
      } else if (row.attempts >= 4) {
        await mark('failed', String(e.message).slice(0, 300), { subject: msg.subject });
      } else {
        await db.query(`UPDATE email_outbox SET attempts = attempts + 1, reason = $2 WHERE id = $1`, [row.id, String(e.message).slice(0, 300)]);
        out.failed++;
      }
    }
  }
  return out;
}

// ---------- Blocked addresses (bounces) ----------

export async function blockEmail(db, email, reason, detailsText = null) {
  await db.query(`INSERT INTO blocked_emails (email, reason, details) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, blocked_at = now()`,
    [String(email).toLowerCase(), reason, detailsText ? String(detailsText).slice(0, 500) : null]);
}

/** Postmark bounce, spam-complaint and subscription-change webhooks. Soft bounces are ignored. */
export async function postmarkWebhook(db, body) {
  const type = body?.RecordType;
  const email = body?.Email || body?.Recipient;
  if (!email) return { ignored: true };
  if (type === 'Bounce' && ['HardBounce', 'BadEmailAddress', 'ManuallyDeactivated', 'SpamNotification', 'Blocked'].includes(body.Type)) {
    await blockEmail(db, email, 'hard_bounce', `${body.Type}: ${body.Description || ''}`); return { blocked: true };
  }
  if (type === 'SpamComplaint') { await blockEmail(db, email, 'spam_complaint', 'Marked as spam'); return { blocked: true }; }
  if (type === 'SubscriptionChange') {
    if (body.SuppressSending) await blockEmail(db, email, 'manual_suppression', body.SuppressionReason || null);
    else await db.query(`DELETE FROM blocked_emails WHERE email = $1 AND reason = 'manual_suppression'`, [String(email).toLowerCase()]);
    return { changed: true };
  }
  return { ignored: true };
}

// ---------- Email choices and one-click unsubscribe ----------

export async function emailChoices(db, memberId) {
  const m = one(await db.query(`SELECT email, ${Object.keys(CHOICES).join(', ')} FROM members WHERE id = $1`, [memberId]));
  const blocked = one(await db.query(`SELECT reason, blocked_at FROM blocked_emails WHERE email = $1`, [m.email]));
  return {
    choices: Object.entries(CHOICES).map(([key, label]) => ({ key, label, on: m[key] })),
    blocked: blocked ? { reason: blocked.reason, since: day(blocked.blocked_at) } : null,
  };
}

export async function setEmailChoices(db, memberId, body = {}) {
  const keys = Object.keys(CHOICES).filter((k) => typeof body[k] === 'boolean');
  if (!keys.length) throw new ClubError('bad_request');
  // Saving a choice here is a choice made on purpose: the genre page won't offer to turn these on later.
  const touch = keys.some((k) => k === 'digest_email' || k === 'offer_email') ? ', genre_email_asked = true' : '';
  await db.query(`UPDATE members SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}${touch} WHERE id = $1`, [memberId, ...keys.map((k) => body[k])]);
  return emailChoices(db, memberId);
}

/** The member asks us to try their address again (after fixing their mailbox). Hard bounces need staff. */
export async function unblockMyEmail(db, memberId) {
  const m = one(await db.query(`SELECT email FROM members WHERE id = $1`, [memberId]));
  const r = await db.query(`DELETE FROM blocked_emails WHERE email = $1 AND reason IN ('inactive', 'manual_suppression') RETURNING email`, [m.email]);
  if (!r.length) throw new ClubError('ask_the_team', 409);
  return emailChoices(db, memberId);
}

/** Unsubscribe link from an email: no sign-in needed, the token identifies the member. */
export async function unsubscribeByToken(db, token, col) {
  if (!/^[0-9a-f-]{36}$/i.test(String(token || '')) || !CHOICES[col]) throw new ClubError('bad_link', 400);
  const r = one(await db.query(`UPDATE members SET ${col} = false${col === 'digest_email' || col === 'offer_email' ? ', genre_email_asked = true' : ''} WHERE email_token = $1 RETURNING id`, [token]));
  if (!r) throw new ClubError('bad_link', 400);
  return { off: col, label: CHOICES[col] };
}

// ---------- Daily jobs: Daily Digest and swap reminders ----------

/** Runs a job at most once per UTC day. */
export async function onceToday(db, job, now, fn) {
  const today = now.toISOString().slice(0, 10);
  const got = await db.query(`INSERT INTO daily_runs (job, day) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING job`, [job, today]);
  if (!got.length) return null;
  return fn();
}

const plural = (n, a, b = a + 's') => `${n} ${n === 1 ? a : b}`;

/** One morning email for members who want it, only when something is waiting. */
export async function queueDigests(db, now = new Date()) {
  const rows = await db.query(
    `SELECT m.id,
       (SELECT count(*)::int FROM requests WHERE sender_id = m.id AND status = 'requested' AND (sender_sees_at IS NULL OR sender_sees_at <= $1)) AS answer,
       (SELECT count(*)::int FROM requests WHERE sender_id = m.id AND status = 'accepted') AS mail,
       (SELECT count(*)::int FROM requests WHERE requester_id = m.id AND status = 'mailed') AS coming,
       (SELECT count(*)::int FROM wish_offers WHERE member_id = m.id AND status = 'open') AS offers,
       (SELECT count(*)::int FROM messages WHERE to_id = m.id AND read_at IS NULL AND NOT deleted_by_recipient AND NOT hidden) AS unread,
       (SELECT count(*)::int FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
         WHERE cardinality(m.favorite_genres) > 0 AND pc.removed_at IS NULL AND pc.posted_at > $2 AND pc.member_id <> m.id AND w.genre = ANY(m.favorite_genres)) AS fresh
     FROM members m WHERE m.status = 'active' AND m.digest_email`, [now, new Date(now.getTime() - 86400e3)]);
  let n = 0;
  for (const r of rows) {
    const items = [];
    if (r.answer) items.push(`${plural(r.answer, 'request')} to answer`);
    if (r.mail) items.push(`${plural(r.mail, 'book')} to mail`);
    if (r.offers) items.push(`${plural(r.offers, 'Wish List offer')} waiting for your yes`);
    if (r.coming) items.push(`${plural(r.coming, 'book')} on the way to you`);
    if (r.unread) items.push(`${plural(r.unread, 'unread message')}`);
    if (!items.length) continue; // nothing waiting: no email, however many new books there are
    // New books in favorite genres ride along with an email that was going out anyway: it never adds one (Liese, Dec 17).
    if (r.fresh) items.push(`${plural(r.fresh, 'new book')} posted in your favorite genres`);
    await sendEmail(db, { memberId: num(r.id), template: 'daily_digest', data: { items, day: now.toISOString().slice(0, 10) } });
    n++;
  }
  return n;
}

// One nudge kind per step of MAILED_REMINDERS.days (step 1 keeps the old name).
const MAILED_REMINDER_KINDS = ['did_it_arrive', 'did_it_arrive_2', 'did_it_arrive_3'];

/**
 * "Please mail" two days before the mail-by date, and the reminders about a mailed book on the days in
 * MAILED_REMINDERS (14, 21, 25 after mailing). One step per request per run, once each. A requester who hasn't logged
 * in for two weeks gets "Please log in" instead of "Did it arrive?", on the same schedule.
 */
export async function queueNudges(db, now = new Date()) {
  const soon = new Date(now.getTime() + 2 * 86400e3).toISOString().slice(0, 10);
  const pm = await db.query(
    `INSERT INTO request_nudges (request_id, kind) SELECT id, 'please_mail' FROM requests
     WHERE status = 'accepted' AND mail_by <= $1 ON CONFLICT DO NOTHING RETURNING request_id`, [soon]);
  for (const r of pm) {
    const q = one(await db.query(`SELECT sender_id FROM requests WHERE id = $1`, [r.request_id]));
    await sendEmail(db, { memberId: num(q.sender_id), template: 'please_mail', data: { requestId: num(r.request_id) } });
  }
  const steps = MAILED_REMINDERS.days;
  if (steps.length > MAILED_REMINDER_KINDS.length || steps.some((d, i) => i && d <= steps[i - 1])) throw new Error('MAILED_REMINDERS.days must be ascending, at most ' + MAILED_REMINDER_KINDS.length);
  const dueAt = (mailedAt, step) => { const m = new Date(mailedAt); return Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate() + steps[step] - 1); }; // day 1 = the day it was mailed
  const mailed = await db.query(
    `SELECT r.id, r.requester_id, r.mailed_at, coalesce(m.last_seen_at, m.joined_on::timestamptz) AS seen_at,
            ARRAY(SELECT kind FROM request_nudges n WHERE n.request_id = r.id) AS done
     FROM requests r JOIN members m ON m.id = r.requester_id
     WHERE r.status = 'mailed' AND r.mailed_at <= $1`, [now]);
  let didItArrive = 0, loginReminders = 0;
  for (const r of mailed) {
    const step = MAILED_REMINDER_KINDS.slice(0, steps.length).findIndex((k) => !r.done.includes(k));
    if (step < 0 || step >= steps.length || dueAt(r.mailed_at, step) > now.getTime()) continue;
    const away = !r.seen_at || (now - new Date(r.seen_at)) / 864e5 >= INACTIVE_REQUESTER.noLoginDays;
    // Nudge row, counter and email together, so a failure never skips a step or counts a notice that was not queued.
    try {
      const sent = await db.tx(async (t) => {
        const got = await t.query(`INSERT INTO request_nudges (request_id, kind) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING request_id`, [r.id, MAILED_REMINDER_KINDS[step]]);
        if (!got.length) return false;
        if (away) await t.query(`UPDATE requests SET login_notices = login_notices + 1, last_notice_at = $2 WHERE id = $1`, [r.id, now]); // lets the system mark it received on the decision day
        await sendEmail(t, { memberId: num(r.requester_id), template: away ? 'login_reminder' : 'did_it_arrive', data: { requestId: num(r.id), ...(away ? {} : { step: step + 1 }) } });
        return true;
      });
      if (sent) away ? loginReminders++ : didItArrive++;
    } catch (e) { console.error('reminder failed for request', num(r.id), e.message); }
  }
  return { pleaseMail: pm.length, didItArrive, loginReminders };
}

// ---------- Staff Desk ----------

export async function outboxForStaff(db, { status = null, limit = 50 } = {}, env = {}) {
  const rows = await db.query(
    `SELECT o.*, coalesce(o.to_email, o.data->>'to', o.data->>'replyTo', m.email) AS addr, m.email_token, m.first_name FROM email_outbox o LEFT JOIN members m ON m.id = o.member_id
     WHERE ($1::text IS NULL OR o.status = $1) ORDER BY o.id DESC LIMIT $2`, [status, Math.min(Number(limit) || 50, 200)]);
  const out = [];
  for (const r of rows) {
    // Staff never see a code that opens an account or a gift, even while the email is still pending.
    const data = parse(r.data);
    const masked = { ...r, data: JSON.stringify({ ...data, code: undefined }) };
    let preview = null;
    try { preview = await renderRow(db, masked, env); } catch { /* shown without a preview */ }
    const hide = (s) => (s == null ? s : String(s).replace(/\b\d{6}\b/g, '••••••').replace(/PBS-[A-Z0-9-]{4,}/gi, 'PBS-••••'));
    out.push({ id: num(r.id), to: r.addr, template: r.template, status: r.status, reason: r.reason, createdAt: r.created_at, subject: hide(r.subject || preview?.subject || null), text: hide(preview?.text || null) });
  }
  return out;
}

export const blockedList = (db) => db.query(`SELECT email, reason, details, blocked_at AS "blockedAt" FROM blocked_emails ORDER BY blocked_at DESC LIMIT 200`);

export async function staffUnblock(db, staffId, email, note) {
  const n = String(note || '').trim();
  if (n.length < 3) throw new ClubError('note_needed');
  const r = await db.query(`DELETE FROM blocked_emails WHERE email = $1 RETURNING email`, [String(email).toLowerCase()]);
  if (!r.length) throw new ClubError('not_found', 404);
  await db.query(`INSERT INTO staff_actions (staff_id, action, target, note) VALUES ($1, 'unblock_email', $2, $3)`, [staffId, 'email', n]);
  return { unblocked: true };
}
