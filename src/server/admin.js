// Staff tools. Every change writes a staff_actions row with the staff member, the member affected
// and a reason. Lookups show only what staff need; addresses appear only on a member's own record.
import { ClubError, one, num } from './db.js';
import { checkNickname } from './account.js';
import { balances, membershipOf, moveRequestTo, undoAutoReceive } from './club.js';

// A date column comes back as a Date (pg) or a string (PGlite): always YYYY-MM-DD.
export const dayOf = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);
const iso = (d) => (d ? new Date(d).toISOString() : null);

export async function requireStaff(db, memberId) {
  const r = one(await db.query(`SELECT is_staff FROM members WHERE id = $1 AND status = 'active'`, [memberId]));
  if (!r || !r.is_staff) throw new ClubError('staff_only', 403);
}

const log = (q, staffId, action, memberId, target, note) =>
  q.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [staffId, action, memberId, target, note]);

function needNote(note) {
  const n = String(note || '').trim();
  if (n.length < 3) throw new ClubError('note_needed');
  return n.slice(0, 500);
}

/** Find members by email, name, nickname or member number. At most 25 results. */
export async function findMembers(db, q) {
  const s = String(q || '').trim();
  if (s.length < 2) return [];
  const rows = await db.query(
    `SELECT id, email, first_name, last_name, nickname, status, joined_on FROM members
     WHERE id::text = $1 OR legacy_id::text = $1 OR email ILIKE $2 OR (first_name || ' ' || last_name) ILIKE $2 OR nickname ILIKE $2
     ORDER BY (lower(nickname) = lower($1)) DESC NULLS LAST, id LIMIT 25`, [s, `%${s.replace(/[%_\\]/g, '\\$&')}%`]);
  return rows.map((r) => ({ id: num(r.id), email: r.email, name: `${r.first_name} ${r.last_name}`, nickname: r.nickname, status: r.status, joinedOn: dayOf(r.joined_on) }));
}

export async function memberRecord(db, memberId) {
  const m = one(await db.query(`SELECT id, legacy_id, email, first_name, last_name, nickname, status, joined_on, vacation_hold, is_staff FROM members WHERE id = $1`, [memberId]));
  if (!m) throw new ClubError('not_found', 404);
  const addr = one(await db.query(`SELECT line1, line2, city, state, zip FROM member_addresses WHERE member_id = $1`, [memberId]));
  const ledger = await db.query(`SELECT kind, amount, reason, request_id, created_at FROM ledger_entries WHERE member_id = $1 ORDER BY id DESC LIMIT 50`, [memberId]);
  const reqs = await db.query(
    `SELECT r.id, r.status, r.requester_id, r.sender_id, r.requested_at, r.received_by_system, r.auto_receive_blocked, r.auto_receive_reason, r.delivered_scan_at, w.title FROM requests r
     JOIN posted_copies pc ON pc.id = r.copy_id JOIN editions e ON e.isbn = pc.isbn JOIN works w ON w.id = e.work_id
     WHERE r.requester_id = $1 OR r.sender_id = $1 ORDER BY r.id DESC LIMIT 50`, [memberId]);
  const actions = await db.query(`SELECT a.action, a.target, a.note, a.created_at, s.first_name AS by FROM staff_actions a JOIN members s ON s.id = a.staff_id WHERE a.member_id = $1 ORDER BY a.id DESC LIMIT 50`, [memberId]);
  return {
    member: { id: num(m.id), legacyId: num(m.legacy_id), email: m.email, name: `${m.first_name} ${m.last_name}`, nickname: m.nickname, status: m.status, joinedOn: dayOf(m.joined_on), vacation: m.vacation_hold, staff: m.is_staff },
    address: addr,
    membership: await membershipOf(db, memberId),
    balances: await balances(db, memberId),
    ledger: ledger.map((l) => ({ kind: l.kind, amount: num(l.amount), reason: l.reason, requestId: num(l.request_id), at: iso(l.created_at) })),
    requests: reqs.map((r) => ({ id: num(r.id), status: r.status, title: r.title, role: num(r.sender_id) === memberId ? 'sender' : 'requester', requestedAt: iso(r.requested_at), disputed: r.status === 'mailed' && !!r.auto_receive_blocked, autoReceived: r.status === 'received' && !!r.received_by_system, autoReceiveReason: r.status === 'received' && r.received_by_system ? r.auto_receive_reason : null, deliveredScanAt: iso(r.delivered_scan_at) })),
    staffActions: actions.map((a) => ({ action: a.action, target: a.target, note: a.note, by: a.by, at: iso(a.created_at) })),
  };
}

const KINDS = { credit: 1, free_swap: 1, money_cents: 1 };

/** Add or take away credits, Free Swaps or PBS Money (in cents), with a reason. */
export async function adjustBalance(db, staffId, memberId, kind, amount, note) {
  const n = needNote(note);
  const amt = Number(amount);
  if (!KINDS[kind] || !Number.isInteger(amt) || amt === 0 || Math.abs(amt) > (kind === 'money_cents' ? 100000 : 100)) throw new ClubError('bad_amount');
  return db.tx(async (t) => {
    const m = one(await t.query(`SELECT id FROM members WHERE id = $1 FOR UPDATE`, [memberId]));
    if (!m) throw new ClubError('not_found', 404);
    const b = await balances(t, memberId);
    const now = { credit: b.credits, free_swap: b.freeSwaps, money_cents: b.moneyCents }[kind];
    if (now + amt < 0) throw new ClubError('would_go_negative');
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, $2, $3, 'staff_adjustment')`, [memberId, kind, amt]);
    await log(t, staffId, 'adjust_balance', memberId, `${kind} ${amt > 0 ? '+' : ''}${amt}`, n);
    return { balances: await balances(t, memberId) };
  });
}

/** Change a member's nickname. Only staff do this, on the member's request (nicknames are permanent otherwise). */
export async function setNickname(db, staffId, memberId, nickname, note) {
  const n = needNote(note);
  const nick = String(nickname || '').trim().slice(0, 30);
  await checkNickname(db, memberId, nick);
  if (one(await db.query(`SELECT 1 FROM members WHERE id = $1 AND nickname = $2`, [memberId, nick]))) throw new ClubError('nothing_changed');
  return db.tx(async (t) => {
    const was = one(await t.query(`SELECT nickname FROM members WHERE id = $1 FOR UPDATE`, [memberId]));
    if (!was) throw new ClubError('not_found', 404);
    try { await t.query(`UPDATE members SET nickname = $2 WHERE id = $1`, [memberId, nick]); }
    catch (e) { if (e.code === '23505') throw new ClubError('nickname_taken', 409); throw e; }
    await log(t, staffId, 'set_nickname', memberId, `${was.nickname || ''} -> ${nick}`.slice(0, 120), n);
    return { nickname: nick };
  });
}

/** Freeze, reopen or close an account. */
export async function setMemberStatus(db, staffId, memberId, status, note) {
  const n = needNote(note);
  if (!['active', 'frozen', 'closed'].includes(status)) throw new ClubError('bad_status');
  if (memberId === staffId) throw new ClubError('not_yourself');
  return db.tx(async (t) => {
    const r = await t.query(`UPDATE members SET status = $2 WHERE id = $1 RETURNING id`, [memberId, status]);
    if (!r.length) throw new ClubError('not_found', 404);
    if (status !== 'active') await t.query(`DELETE FROM sessions WHERE member_id = $1`, [memberId]);
    await log(t, staffId, 'set_status', memberId, status, n);
    return { status };
  });
}

/** Settle a request for members: cancel it, mark it received or lost. Credits move as the rules say. */
export async function settleRequest(db, staffId, requestId, to, note, now = new Date()) {
  const n = needNote(note);
  if (to === 'undo_auto_received') {
    const q = one(await db.query(`SELECT requester_id FROM requests WHERE id = $1`, [requestId]));
    if (!q) throw new ClubError('not_found', 404);
    await undoAutoReceive(db, requestId, now);
    await log(db, staffId, 'undo_auto_received', num(q.requester_id), `request ${requestId}: received by the system -> mailed`, n);
    return { status: 'mailed' };
  }
  if (!['canceled_by_sender', 'canceled_by_requester', 'received', 'received_with_problem', 'lost', 'expired'].includes(to)) throw new ClubError('bad_status');
  const r = one(await db.query(`SELECT requester_id, sender_id, status FROM requests WHERE id = $1`, [requestId]));
  if (!r) throw new ClubError('not_found', 404);
  // Staff act on behalf of whichever side the rules give the move to.
  const actor = { canceled_by_sender: num(r.sender_id), canceled_by_requester: num(r.requester_id), received: num(r.requester_id), received_with_problem: num(r.requester_id) }[to] ?? 'system';
  await moveRequestTo(db, actor, requestId, to, now, { staff: true });
  await log(db, staffId, 'settle_request', num(r.requester_id), `request ${requestId}: ${r.status} -> ${to}`, n);
  return { status: to };
}

/** Hide or show a forum post or topic. */
export async function moderate(db, staffId, kind, id, hidden, note) {
  const n = needNote(note);
  const table = { post: 'forum_posts', topic: 'forum_topics' }[kind];
  if (!table) throw new ClubError('bad_request');
  return db.tx(async (t) => {
    const r = one(await t.query(`UPDATE ${table} SET hidden = $2 WHERE id = $1 RETURNING member_id`, [id, !!hidden]));
    if (!r) throw new ClubError('not_found', 404);
    await log(t, staffId, hidden ? `hide_${kind}` : `show_${kind}`, num(r.member_id), `${kind} ${id}`, n);
    return { hidden: !!hidden };
  });
}

export async function tickets(db, status = 'open', kind = null) {
  const rows = await db.query(
    `SELECT t.id, t.kind, t.subject, t.body, t.status, t.created_at, t.reply_to, t.staff_note, t.reply, t.request_id, m.id AS member_id, m.email,
            w.title AS book, coalesce(sd.nickname, sd.first_name) AS sender
     FROM support_tickets t LEFT JOIN members m ON m.id = t.member_id
     LEFT JOIN requests r ON r.id = t.request_id LEFT JOIN posted_copies pc ON pc.id = r.copy_id
     LEFT JOIN editions e ON e.isbn = pc.isbn LEFT JOIN works w ON w.id = e.work_id LEFT JOIN members sd ON sd.id = r.sender_id
     WHERE t.status = $1 AND ($2::text IS NULL OR t.kind = $2) ORDER BY t.created_at LIMIT 100`, [status, ['question', 'problem'].includes(kind) ? kind : null]);
  return rows.map((r) => ({ id: num(r.id), kind: r.kind, subject: r.subject, body: r.body, status: r.status, at: iso(r.created_at), memberId: num(r.member_id), replyTo: r.email || r.reply_to, staffNote: r.staff_note, reply: r.reply, requestId: num(r.request_id), book: r.book, sender: r.sender }));
}

/** Answer, close or reopen a question. A reply (optional) is shown to the member on their Help page and emailed. */
export async function closeTicket(db, staffId, ticketId, status, note, reply = null) {
  const n = needNote(note);
  if (!['answered', 'closed', 'open'].includes(status)) throw new ClubError('bad_status');
  const text = reply ? String(reply).replace(/\r/g, '').trim().slice(0, 5000) : null;
  return db.tx(async (t) => {
    const r = one(await t.query(
      `UPDATE support_tickets SET status = $2, staff_note = $3, closed_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END,
              reply = coalesce($4, reply), replied_at = CASE WHEN $4::text IS NULL THEN replied_at ELSE now() END
       WHERE id = $1 RETURNING member_id, reply_to, subject`, [ticketId, status, n, text]));
    if (!r) throw new ClubError('not_found', 404);
    if (text) await t.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, 'help_reply', $2)`, [r.member_id, JSON.stringify({ ticketId, subject: r.subject, replyTo: r.member_id ? null : r.reply_to })]);
    await log(t, staffId, 'ticket', num(r.member_id), `ticket ${ticketId} -> ${status}${text ? ' (replied)' : ''}`, n);
    return { status };
  });
}

/** Club numbers for the staff home page. */
export async function overview(db) {
  return one(await db.query(
    `SELECT (SELECT count(*)::int FROM members WHERE status = 'active') AS members,
            (SELECT count(*)::int FROM posted_copies WHERE removed_at IS NULL) AS books_posted,
            (SELECT count(*)::int FROM requests WHERE status = 'requested') AS awaiting_answer,
            (SELECT count(*)::int FROM requests WHERE status = 'accepted') AS awaiting_mail,
            (SELECT count(*)::int FROM requests WHERE status = 'mailed') AS in_the_mail,
            (SELECT count(*)::int FROM requests WHERE status = 'mailed' AND auto_receive_blocked) AS disputed_auto_receive,
            (SELECT count(*)::int FROM wish_offers WHERE status = 'open') AS open_offers,
            (SELECT count(*)::int FROM support_tickets WHERE status = 'open') AS open_questions,
            (SELECT coalesce(sum(amount), 0)::bigint FROM ledger_entries WHERE kind = 'money_cents') AS pbs_money_cents`));
}

export async function recentActions(db, limit = 100) {
  const rows = await db.query(
    `SELECT a.id, a.action, a.target, a.note, a.created_at, a.member_id, s.first_name AS by FROM staff_actions a JOIN members s ON s.id = a.staff_id ORDER BY a.id DESC LIMIT $1`, [limit]);
  return rows.map((a) => ({ id: num(a.id), action: a.action, target: a.target, note: a.note, memberId: num(a.member_id), by: a.by, at: iso(a.created_at) }));
}
