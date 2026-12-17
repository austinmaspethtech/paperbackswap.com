// Books for Schools (Liese, Dec 17; was Books for Kids): members nominate schools, staff vet them and set a
// target, members give Book Credits or PBS Money, and when the target is reached PBS buys NEW books and sends
// them. No books are mailed by members and PBS has no receiving address. Donors earn a yearly apple.
// docs/features/books-for-kids.md.
import { ClubError, one, num } from './db.js';
import { sendEmail } from './email.js';
import { balances } from './club.js';
import { KIDS_CREDIT_CENTS } from '../lib/rules.js';

const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const AGES = ['Picture books', 'Early readers', 'Middle grade', 'Teen', 'A mix'];
const STATES = /^[A-Z]{2}$/;

const log = (q, staffId, action, memberId, target, note) =>
  q.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [staffId, action, memberId, target, note]);

/** The public page: running totals and the vetted schools with how close each is to its target. */
export async function kidsOverview(db) {
  const [t] = await db.query(
    `SELECT COALESCE(SUM(value_cents), 0)::int AS raised, count(DISTINCT member_id)::int AS givers, count(DISTINCT school_id)::int AS schools_given FROM kids_gifts`);
  const [d] = await db.query(`SELECT count(*)::int AS n FROM kids_schools WHERE delivered_at IS NOT NULL`);
  const schools = await db.query(
    `SELECT s.id, s.name, s.city, s.state, s.ages, s.target_cents, s.books_bought_at, s.delivered_at,
            COALESCE((SELECT SUM(value_cents) FROM kids_gifts g WHERE g.school_id = s.id), 0)::int AS raised
       FROM kids_schools s WHERE s.status = 'approved' ORDER BY (s.delivered_at IS NOT NULL), s.state, s.name`);
  return {
    totals: { raisedCents: t.raised, givers: t.givers, schoolsGivenTo: t.schools_given, schoolsDelivered: d.n },
    creditCents: KIDS_CREDIT_CENTS,
    schools: schools.map((s) => ({
      id: num(s.id), name: s.name, city: s.city, state: s.state, ages: s.ages,
      targetCents: s.target_cents, raisedCents: s.raised, stage: stageOf(s),
    })),
  };
}

/** collecting -> funded (target reached) -> bought (PBS ordered new books) -> delivered. */
function stageOf(s) {
  if (s.delivered_at) return 'delivered';
  if (s.books_bought_at) return 'bought';
  if (s.target_cents && s.raised >= s.target_cents) return 'funded';
  return 'collecting';
}

/** Nominate a school (or a classroom, or a school library). Staff look it over before it's listed. */
export async function nominateSchool(db, memberId, body = {}, now = new Date()) {
  const name = clean(body.name, 120);
  const city = clean(body.city, 60);
  const state = clean(body.state, 2).toUpperCase();
  const why = clean(body.why, 1000) || null;
  if (name.length < 3 || city.length < 2 || !STATES.test(state)) throw new ClubError('school_details');
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM kids_schools WHERE nominated_by = $1 AND created_at > $2`, [memberId, new Date(now.getTime() - 7 * 864e5)]);
  if (n >= 5) throw new ClubError('too_many_nominations', 429);
  const dup = one(await db.query(`SELECT id FROM kids_schools WHERE lower(name) = lower($1) AND lower(city) = lower($2) AND state = $3 AND status IN ('nominated', 'approved')`, [name, city, state]));
  if (dup) return { id: num(dup.id), already: true };
  const r = one(await db.query(`INSERT INTO kids_schools (name, city, state, why, nominated_by, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [name, city, state, why, memberId, now]));
  return { id: num(r.id), already: false };
}

/**
 * Give Book Credits or PBS Money to a vetted school. The gift comes out of the member's balance at once.
 * A credit counts for KIDS_CREDIT_CENTS toward the target (the price of a credit).
 */
export async function giveToSchool(db, memberId, body = {}, now = new Date()) {
  const kind = body.kind === 'money_cents' ? 'money_cents' : body.kind === 'credit' ? 'credit' : null;
  if (!kind) throw new ClubError('bad_request');
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount < 1 || amount > (kind === 'credit' ? 100 : 100000)) throw new ClubError('bad_amount');
  return db.tx(async (t) => {
    if (!one(await t.query(`SELECT id FROM members WHERE id = $1 AND status = 'active' FOR UPDATE`, [memberId]))) throw new ClubError('not_a_member', 403);
    const s = one(await t.query(`SELECT id, name FROM kids_schools WHERE id = $1 AND status = 'approved' AND books_bought_at IS NULL AND target_cents IS NOT NULL FOR UPDATE`, [Math.trunc(Number(body.schoolId))]));
    if (!s) throw new ClubError('school_not_open', 409);
    const b = await balances(t, memberId);
    if ((kind === 'credit' ? b.credits : b.moneyCents) < amount) throw new ClubError('not_enough_to_give');
    const value = kind === 'credit' ? amount * KIDS_CREDIT_CENTS : amount;
    const g = one(await t.query(`INSERT INTO kids_gifts (member_id, school_id, kind, amount, value_cents, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [memberId, s.id, kind, amount, value, now]));
    await t.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason, external_ref, created_at) VALUES ($1, $2, $3, 'school_gift', $4, $5)`,
      [memberId, kind, -amount, `school_gift:${g.id}`, now]);
    return { ok: true, school: s.name, kind, amount, valueCents: value };
  });
}

/** One apple for each calendar year the member gave to a school. */
export async function apples(db, memberId) {
  const rows = await db.query(`SELECT DISTINCT extract(year FROM created_at AT TIME ZONE 'UTC')::int AS y FROM kids_gifts WHERE member_id = $1 ORDER BY y`, [memberId]);
  return rows.map((r) => r.y);
}

export async function myGiving(db, memberId) {
  const gifts = await db.query(
    `SELECT g.kind, g.amount, g.value_cents, g.created_at, s.name FROM kids_gifts g JOIN kids_schools s ON s.id = g.school_id WHERE g.member_id = $1 ORDER BY g.id DESC LIMIT 50`, [memberId]);
  const noms = await db.query(`SELECT name, city, state, status FROM kids_schools WHERE nominated_by = $1 ORDER BY created_at DESC LIMIT 20`, [memberId]);
  return {
    apples: await apples(db, memberId),
    gifts: gifts.map((g) => ({ school: g.name, kind: g.kind, amount: g.amount, valueCents: g.value_cents, on: day(g.created_at) })),
    nominations: noms.map((s) => ({ name: s.name, city: s.city, state: s.state, status: s.status })),
  };
}

// ---------- Staff ----------

export async function kidsQueue(db) {
  const schools = await db.query(
    `SELECT s.*, coalesce(m.nickname, m.first_name) AS nominator,
            COALESCE((SELECT SUM(value_cents) FROM kids_gifts g WHERE g.school_id = s.id), 0)::int AS raised
       FROM kids_schools s LEFT JOIN members m ON m.id = s.nominated_by
      WHERE s.status IN ('nominated', 'approved') ORDER BY s.status DESC, s.created_at LIMIT 200`);
  return {
    schools: schools.map((s) => ({
      id: num(s.id), name: s.name, city: s.city, state: s.state, why: s.why, ages: s.ages, shipTo: s.ship_to, status: s.status, nominator: s.nominator,
      targetCents: s.target_cents, raisedCents: s.raised, stage: stageOf(s),
    })),
  };
}

/** Approve or decline a nominated school, and keep its target and delivery details (staff only). */
export async function decideSchool(db, staffId, schoolId, body = {}, now = new Date()) {
  const to = body.to;
  if (!['approved', 'declined', 'closed'].includes(to)) throw new ClubError('bad_status');
  const note = clean(body.note, 300);
  if (note.length < 3) throw new ClubError('note_needed');
  const shipTo = clean(body.shipTo, 600) || null;
  const ages = clean(body.ages, 60) || null;
  let target = null;
  if (body.targetDollars !== undefined && body.targetDollars !== '' && body.targetDollars !== null) {
    target = Math.round(Number(body.targetDollars) * 100);
    if (!(target >= 500 && target <= 1000000)) throw new ClubError('bad_target');
  }
  if (to !== 'approved') {
    const [g] = await db.query(`SELECT count(*)::int AS n FROM kids_gifts WHERE school_id = $1`, [schoolId]);
    const s0 = one(await db.query(`SELECT books_bought_at FROM kids_schools WHERE id = $1`, [schoolId]));
    if (g.n > 0 && s0 && !s0.books_bought_at) throw new ClubError('school_has_gifts', 409);
  }
  if (to === 'approved' && target == null && !one(await db.query(`SELECT 1 FROM kids_schools WHERE id = $1 AND target_cents IS NOT NULL`, [schoolId]))) throw new ClubError('bad_target');
  const r = await db.query(
    `UPDATE kids_schools SET status = $2, decided_at = $3, ship_to = COALESCE($4, ship_to), ages = COALESCE($5, ages), target_cents = COALESCE($6, target_cents)
      WHERE id = $1 RETURNING name, nominated_by`, [schoolId, to, now, shipTo, ages, target]);
  if (!r.length) throw new ClubError('not_found', 404);
  await log(db, staffId, `kids_school_${to}`, num(r[0].nominated_by), r[0].name, note);
  return { status: to };
}

/** PBS ordered new books for a school whose target was reached, or the school has them. Staff only. */
export async function schoolStage(db, staffId, schoolId, to, note, now = new Date()) {
  if (!['bought', 'delivered'].includes(to)) throw new ClubError('bad_status');
  const n = clean(note, 300);
  if (n.length < 3) throw new ClubError('note_needed');
  const s = one(await db.query(
    `SELECT s.name, s.target_cents, s.books_bought_at, s.delivered_at, COALESCE((SELECT SUM(value_cents) FROM kids_gifts g WHERE g.school_id = s.id), 0)::int AS raised
       FROM kids_schools s WHERE s.id = $1 AND s.status = 'approved'`, [schoolId]));
  if (!s) throw new ClubError('not_found', 404);
  if (to === 'bought' && (s.books_bought_at || !s.target_cents || s.raised < s.target_cents)) throw new ClubError('bad_status', 409);
  if (to === 'delivered' && (!s.books_bought_at || s.delivered_at)) throw new ClubError('bad_status', 409);
  const col = to === 'bought' ? 'books_bought_at' : 'delivered_at';
  const done = await db.tx(async (t) => {
    const u = await t.query(`UPDATE kids_schools SET ${col} = $2 WHERE id = $1 AND ${col} IS NULL RETURNING id`, [schoolId, now]);
    if (!u.length) return false;
    await log(t, staffId, `kids_school_${to}`, null, s.name, n);
    return true;
  });
  if (!done) throw new ClubError('bad_status', 409);
  if (to === 'delivered') {
    const givers = await db.query(`SELECT DISTINCT member_id FROM kids_gifts WHERE school_id = $1`, [schoolId]);
    for (const g of givers) await sendEmail(db, { memberId: num(g.member_id), template: 'kids_books_delivered', data: { school: s.name } });
  }
  return { stage: to };
}
