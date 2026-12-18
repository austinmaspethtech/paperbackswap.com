// Who a request should go to, and whether a sender has earned Instant Credit (Dec 18).
import { num } from './db.js';
import { sendingRecord, rankSenders, DIRECTED_DELIVERY } from '../lib/rules.js';

// A "send" is a request the sender said yes to. Good = it arrived with no problem. Lost, canceled by the sender
// or never mailed after the yes are not good; a problem report is not good either.
const FINISHED = `('received', 'received_with_problem', 'lost', 'canceled_by_sender', 'expired')`;

/** Sending records for several members at once: { [id]: { sends, good, share, goodRecord } }. */
export async function sendingRecords(q, memberIds) {
  const out = {};
  for (const id of memberIds) out[id] = sendingRecord();
  if (!memberIds.length) return out;
  const rows = await q.query(
    `SELECT sender_id, count(*)::int AS sends, count(*) FILTER (WHERE status = 'received')::int AS good
     FROM requests WHERE sender_id = ANY($1::bigint[]) AND accepted_at IS NOT NULL AND status IN ${FINISHED}
     GROUP BY sender_id`, [memberIds]);
  for (const r of rows) out[num(r.sender_id)] = sendingRecord({ sends: r.sends, good: r.good });
  return out;
}

/** How quickly each sender answers, in hours: their most recent answered requests. */
async function answerHours(q, memberIds) {
  if (!memberIds.length) return {};
  const rows = await q.query(
    `SELECT sender_id, avg(extract(epoch FROM (answered - started)) / 3600.0) AS hours FROM (
       SELECT sender_id, coalesce(sender_sees_at, requested_at) AS started,
              CASE WHEN status = 'declined' THEN closed_at WHEN status = 'expired' AND accepted_at IS NULL THEN coalesce(sender_sees_at, requested_at) + interval '4 days' ELSE accepted_at END AS answered,
              row_number() OVER (PARTITION BY sender_id ORDER BY requested_at DESC) AS n
       FROM requests WHERE sender_id = ANY($1::bigint[]) AND (accepted_at IS NOT NULL OR status = 'declined' OR status = 'expired')) x
     WHERE n <= $2 AND answered IS NOT NULL GROUP BY sender_id`, [memberIds, DIRECTED_DELIVERY.lookbackSends]);
  return Object.fromEntries(rows.map((r) => [num(r.sender_id), Math.max(0, Number(r.hours))]));
}

/** Directed Delivery: the free copy ids of a work, best sender first. `rows` need { id, member_id, posted_at }. */
export async function directedOrder(q, rows, requesterId) {
  if (rows.length < 2) return rows.map((r) => num(r.id));
  const senderIds = [...new Set(rows.map((r) => num(r.member_id)))];
  const [records, hours, zips, mine] = await Promise.all([
    sendingRecords(q, senderIds), answerHours(q, senderIds),
    q.query(`SELECT member_id, zip, military FROM member_addresses WHERE member_id = ANY($1::bigint[])`, [senderIds]),
    q.query(`SELECT zip, military FROM member_addresses WHERE member_id = $1`, [requesterId]),
  ]);
  const zipOf = Object.fromEntries(zips.map((z) => [num(z.member_id), z.military ? null : z.zip]));
  const my = mine[0] && !mine[0].military ? mine[0].zip : null;
  return rankSenders(rows.map((r) => {
    const s = num(r.member_id);
    return { id: num(r.id), postedAt: r.posted_at, zip: zipOf[s] ?? null, answerHours: hours[s] ?? null, sends: records[s].sends, good: records[s].good };
  }), my).map((c) => c.id);
}
