// Liese, Dec 21: the system marks a mailed book received on the system action date if the requester hasn't logged in within
// the 14 days before it, or if USPS scanned it delivered before it. Staff can undo either.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { requestCopy, moveRequestTo, sweep, undoAutoReceive } from '../src/server/club.js';
import { settleRequest } from '../src/server/admin.js';
import { queueNudges } from '../src/server/email.js';
import { overview } from '../src/server/admin.js';
import { handleHook } from '../src/server/hooks.js';
import * as postage from '../src/server/postage.js';
import { ledgerCheck } from '../src/server/ledger-check.js';
import { AUTO_RECEIVE } from '../src/lib/rules.js';

let h;
beforeEach(async () => { h = await freshDb(); });
const T0 = new Date('2026-12-01T12:00:00Z');
const at = (days) => new Date(T0.getTime() + days * 864e5);
const A = 25.5; // mailed on day 1 (Dec 2 at noon-ish); the system action date is day 26, midnight UTC = 25.5 days after T0 noon
const seen = (id, d) => h.db.query(`UPDATE members SET last_seen_at = $2 WHERE id = $1`, [id, d]);
const status = async (id) => (await h.db.query(`SELECT status FROM requests WHERE id = $1`, [id]))[0].status;

async function mailed({ label = true } = {}) {
  const sender = await h.member('sender'); const reader = await h.member('reader', { credits: 2 });
  await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'OH', '45402')`, [reader]);
  const w = await h.work('Sample Title');
  const copy = await h.post(sender, w.isbn);
  const { requestId } = await requestCopy(h.db, reader, copy, T0);
  await moveRequestTo(h.db, sender, requestId, 'accepted', at(1));
  await moveRequestTo(h.db, sender, requestId, 'mailed', at(1));
  const tracking = 'TEST9400' + requestId;
  if (label) await h.db.query(`INSERT INTO postage_labels (request_id, member_id, service, ounces, postage_cents, fee_cents, provider, tracking, status) VALUES ($1, $2, 'media_mail', 10, 455, 55, 'easypost-test', $3, 'in_transit')`, [requestId, sender, tracking]);
  return { sender, reader, requestId, tracking };
}

describe('a delivered scan from USPS', () => {
  it('marks the book received on the system action date, even when the requester logs in often', async () => {
    const s = await mailed();
    await seen(s.reader, at(25)); // active
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(5));
    expect((await sweep(h.db, at(A - 1))).receivedBySystem ?? 0).toBe(0); // not before the action date
    expect(await status(s.requestId)).toBe('mailed');
    expect(await sweep(h.db, at(A + 0.5))).toMatchObject({ receivedBySystem: 1, receivedByScan: 1 });
    expect(await status(s.requestId)).toBe('received');
    expect((await h.credits(s.sender)).credits).toBe(1);
    const r = (await h.db.query(`SELECT received_by_system, auto_receive_reason FROM requests WHERE id = $1`, [s.requestId]))[0];
    expect(r).toMatchObject({ received_by_system: true, auto_receive_reason: 'delivered_scan' });
  });

  it('keeps the first delivered scan, and in_transit scans change nothing', async () => {
    const s = await mailed();
    await postage.trackingUpdate(h.db, s.tracking, 'in_transit', at(3));
    expect((await h.db.query(`SELECT delivered_scan_at FROM requests WHERE id = $1`, [s.requestId]))[0].delivered_scan_at).toBeNull();
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(6), at(5));
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(8), at(7));
    expect(new Date((await h.db.query(`SELECT delivered_scan_at FROM requests WHERE id = $1`, [s.requestId]))[0].delivered_scan_at).getTime()).toBe(at(5).getTime());
  });

  it('a scan on or after the action date does not count: an active requester\'s book is lost', async () => {
    const s = await mailed();
    await seen(s.reader, at(25));
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(A + 0.2));
    await sweep(h.db, at(A + 0.5));
    expect(await status(s.requestId)).toBe('lost');
  });

  it('a book without a scan, sent by an active requester, is lost', async () => {
    const s = await mailed();
    await seen(s.reader, at(25));
    await sweep(h.db, at(A + 0.5));
    expect(await status(s.requestId)).toBe('lost');
  });

  it('arrives from the EasyPost webhook with the scan time', async () => {
    const s = await mailed();
    const body = JSON.stringify({ description: 'tracker.updated', result: { tracking_code: s.tracking, status: 'delivered', tracking_details: [{ status: 'in_transit', datetime: '2026-12-03T10:00:00Z' }, { status: 'delivered', datetime: '2026-12-05T15:30:00Z' }] } });
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('whsec'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const res = await handleHook(new Request('https://x.test/api/hooks/easypost', { method: 'POST', body, headers: { 'x-hmac-signature': `hmac-sha256-hex=${sig}` } }), { db: h.db, env: { EASYPOST_WEBHOOK_SECRET: 'whsec' }, now: at(5) });
    expect(res.status).toBe(200);
    expect(new Date((await h.db.query(`SELECT delivered_scan_at FROM requests WHERE id = $1`, [s.requestId]))[0].delivered_scan_at).toISOString()).toBe('2026-12-05T15:30:00.000Z');
  });
});

describe('a requester who has not logged in', () => {
  it('has the book marked received if unseen for the 14 days before the action date, with no reminder needed first', async () => {
    const s = await mailed({ label: false });
    await seen(s.reader, at(A - 14.5));
    expect(await sweep(h.db, at(A + 0.5))).toMatchObject({ receivedBySystem: 1, receivedInactive: 1 });
    expect((await h.db.query(`SELECT auto_receive_reason FROM requests WHERE id = $1`, [s.requestId]))[0].auto_receive_reason).toBe('inactive');
  });
  it('is lost if they logged in within those 14 days', async () => {
    const s = await mailed({ label: false });
    await seen(s.reader, at(A - 13.5));
    await sweep(h.db, at(A + 0.5));
    expect(await status(s.requestId)).toBe('lost');
  });
});

describe('staff undo an auto-received book', () => {
  it('puts it back on its way, takes back the sender credit, and the system never does it again', async () => {
    const s = await mailed();
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(5));
    await sweep(h.db, at(A + 0.5));
    expect((await h.credits(s.sender)).credits).toBe(1);
    const staff = await h.member('staff');
    await expect(settleRequest(h.db, staff, s.requestId, 'undo_auto_received', '', at(A + 1))).rejects.toThrow(); // a reason is required
    await settleRequest(h.db, staff, s.requestId, 'undo_auto_received', 'Sample: member says it never came', at(A + 1));
    expect(await status(s.requestId)).toBe('mailed');
    expect((await h.credits(s.sender)).credits).toBe(0);
    expect((await h.db.query(`SELECT removed_at FROM posted_copies pc JOIN requests r ON r.copy_id = pc.id WHERE r.id = $1`, [s.requestId]))[0].removed_at).toBeNull();
    expect(await sweep(h.db, at(A + 2))).toMatchObject({ lost: 0 }); // staff settle it; the sweep leaves it alone
    expect(await status(s.requestId)).toBe('mailed');
    expect((await overview(h.db)).disputed_auto_receive).toBe(1);
    // staff then settle it by hand
    await settleRequest(h.db, staff, s.requestId, 'lost', 'Sample: confirmed lost', at(A + 2));
    expect(await status(s.requestId)).toBe('lost');
    expect((await h.credits(s.reader)).credits).toBe(2); // requester's credit is back
  });

  it('only works on a request the system marked received', async () => {
    const s = await mailed();
    await expect(undoAutoReceive(h.db, s.requestId, at(2))).rejects.toMatchObject({ code: 'bad_status' }); // still mailed
    await moveRequestTo(h.db, s.reader, s.requestId, 'received', at(3));
    await expect(undoAutoReceive(h.db, s.requestId, at(4))).rejects.toMatchObject({ code: 'bad_status' }); // received by the member
  });
});

describe('undo leaves the books clean', () => {
  const clean = async () => (await ledgerCheck(h.db, at(40), { notify: false })).ok;
  async function undone() {
    const s = await mailed();
    await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(5));
    await sweep(h.db, at(A + 0.5));
    const staff = await h.member('staff');
    const before = (await h.db.query(`SELECT count(*)::int AS n FROM email_outbox WHERE member_id = $1`, [s.reader]))[0].n;
    await settleRequest(h.db, staff, s.requestId, 'undo_auto_received', 'Sample: disputed', at(A + 1));
    const after = (await h.db.query(`SELECT count(*)::int AS n FROM email_outbox WHERE member_id = $1`, [s.reader]))[0].n;
    return { s, staff, before, after };
  }
  it('does not email the requester that the book is on its way', async () => {
    const { before, after } = await undone();
    expect(after).toBe(before);
  });
  it('passes the nightly ledger check after undo and after undo then received', async () => {
    const a = await undone();
    expect(await clean()).toBe(true);
    await settleRequest(h.db, a.staff, a.s.requestId, 'received', 'Sample: it did arrive', at(A + 2));
    expect((await h.credits(a.s.sender)).credits).toBe(1);
    expect(await clean()).toBe(true);
  }, 60000);
  it('passes the ledger check after undo then lost', async () => {
    const a = await undone();
    await settleRequest(h.db, a.staff, a.s.requestId, 'lost', 'Sample: lost', at(A + 2));
    expect(await clean()).toBe(true);
  });
  it('can undo a book the system marked received for an inactive requester', async () => {
    const s = await mailed({ label: false });
    await seen(s.reader, at(0));
    await sweep(h.db, at(A + 0.5));
    expect((await h.db.query(`SELECT auto_receive_reason FROM requests WHERE id = $1`, [s.requestId]))[0].auto_receive_reason).toBe('inactive');
    await undoAutoReceive(h.db, s.requestId, at(A + 1));
    expect(await status(s.requestId)).toBe('mailed');
  });
});

describe('the switches', () => {
  async function flip(key, fn) {
    const old = AUTO_RECEIVE[key]; AUTO_RECEIVE[key] = false;
    try { await fn(); } finally { AUTO_RECEIVE[key] = old; }
  }
  it('whenDeliveredScan off: a scanned book from an active requester is lost', async () => {
    await flip('whenDeliveredScan', async () => {
      const s = await mailed(); await seen(s.reader, at(25));
      await postage.trackingUpdate(h.db, s.tracking, 'delivered', at(5));
      await sweep(h.db, at(A + 0.5));
      expect(await status(s.requestId)).toBe('lost');
    });
  });
  it('whenInactive off: an away requester\'s book is lost, and no "please log in" email goes out', async () => {
    await flip('whenInactive', async () => {
      const s = await mailed({ label: false }); await seen(s.reader, at(-30));
      await queueNudges(h.db, at(13.6)); await sweep(h.db, at(A - 1.5)); await queueNudges(h.db, at(24.6));
      expect(await h.lastMail(s.reader, 'login_reminder')).toBeFalsy();
      await sweep(h.db, at(A + 0.5));
      expect(await status(s.requestId)).toBe('lost');
    });
  });
});
