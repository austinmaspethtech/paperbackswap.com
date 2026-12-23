// API routes for the Kiosk, gift certificates, Printable Postage and email choices.
// Same shape as ROUTES in api.js, which adds these to its list.
// Webhooks and the one-click unsubscribe come from other sites, so they're handled in hooks.js instead.
import { ClubError, num } from './db.js';
import * as kiosk from './kiosk.js';
import * as postage from './postage.js';
import * as email from './email.js';
import { providerStatus } from './providers.js';

const ID = '(\\d{1,15})';
const ctx = (c) => ({ env: c.env, fetch: c.fetch, now: c.now });

export const KIOSK_ROUTES = (json) => [
  // Kiosk
  ['GET', '/api/kiosk', 'member', async (c) => json(await kiosk.kioskInfo(c.db, c.me.id, ctx(c)))],
  ['POST', '/api/kiosk/checkout', 'member', async (c) => json(await kiosk.startCheckout(c.db, c.me.id, c.body, ctx(c)))],
  ['GET', `/api/kiosk/payments/${ID}`, 'member', async (c) => json(await kiosk.paymentFor(c.db, c.me.id, num(c.m[1]), ctx(c)))],
  ['POST', `/api/kiosk/payments/${ID}/test-pay`, 'member', async (c) => json(await kiosk.testPay(c.db, c.me.id, num(c.m[1]), ctx(c)))],
  ['POST', `/api/kiosk/payments/${ID}/cancel`, 'member', async (c) => json(await kiosk.cancelPayment(c.db, c.me.id, num(c.m[1])))],
  ['POST', '/api/gift/redeem', 'member', async (c) => json(await kiosk.redeemGift(c.db, c.me.id, c.body.code, c.now))],

  // Printable Postage
  ['GET', '/api/postage/free-label', 'member', async (c) => json(await postage.freeLabelStatus(c.db, c.me.id, c.now))],
  ['GET', `/api/postage/requests/${ID}`, 'member', async (c) => json(await postage.labelsFor(c.db, c.me.id, num(c.m[1])))],
  ['POST', `/api/postage/requests/${ID}/quote`, 'member', async (c) => json(await postage.quote(c.db, c.me.id, num(c.m[1]), c.body.ounces, ctx(c)))],
  ['POST', `/api/postage/requests/${ID}/buy`, 'member', async (c) => json(await postage.buyLabel(c.db, c.me.id, num(c.m[1]), c.body, ctx(c)))],
  ['POST', `/api/postage/labels/${ID}/void`, 'member', async (c) => json(await postage.voidLabel(c.db, c.me.id, num(c.m[1]), ctx(c)))],
  ['POST', `/api/postage/labels/${ID}/test-scan`, 'member', async (c) => json(await postage.testScan(c.db, c.me.id, num(c.m[1]), ctx(c)))],
  ['GET', `/api/postage/labels/${ID}/pdf`, 'member', async (c) => postage.labelPdf(c.db, c.me.id, num(c.m[1]), c.env)],

  // Email choices
  ['GET', '/api/email/choices', 'member', async (c) => json(await email.emailChoices(c.db, c.me.id))],
  ['POST', '/api/email/choices', 'member', async (c) => json(await email.setEmailChoices(c.db, c.me.id, c.body))],
  ['POST', '/api/email/try-again', 'member', async (c) => json(await email.unblockMyEmail(c.db, c.me.id))],

  // Staff Desk: payments, refunds, the email outbox and blocked addresses
  ['GET', '/api/admin/providers', 'staff', async (c) => json(providerStatus(c.env))],
  ['GET', '/api/admin/payments', 'staff', async (c) => json(await kiosk.paymentsForStaff(c.db, { memberId: num(c.url.searchParams.get('member')) || null }))],
  ['POST', `/api/admin/payments/${ID}/refund`, 'staff', async (c) => json(await kiosk.refundPayment(c.db, c.me.id, num(c.m[1]), c.body.note, { ...ctx(c), override: c.body.override === true }))],
  ['GET', '/api/admin/email', 'staff', async (c) => json(await email.outboxForStaff(c.db, { status: c.url.searchParams.get('status') || null }, c.env))],
  ['GET', '/api/admin/email/blocked', 'staff', async (c) => json(await email.blockedList(c.db))],
  ['POST', '/api/admin/email/unblock', 'staff', async (c) => json(await email.staffUnblock(c.db, c.me.id, c.body.email, c.body.note))],
  ['POST', '/api/admin/email/send-now', 'staff', async (c) => json(await email.deliverOutbox(c.db, { env: c.env, fetch: c.fetch }))],
];

export { ClubError };
