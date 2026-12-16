// Books for Kids (Austin, Dec 16): members nominate schools and pledge children's books. Staff approve
// schools, assign each pledge to a school (or a PBS hub) with mailing details, and record arrivals.
// docs/features/books-for-kids.md. Postage is the member's own, as for any swap (test mode here).
import { ClubError, one, num } from './db.js';
import { sendEmail } from './email.js';

const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const AGES = ['Picture books', 'Early readers', 'Middle grade', 'Teen', 'A mix'];
const STATES = /^[A-Z]{2}$/;

const log = (q, staffId, action, memberId, target, note) =>
  q.query(`INSERT INTO staff_actions (staff_id, action, member_id, target, note) VALUES ($1, $2, $3, $4, $5)`, [staffId, action, memberId, target, note]);

/** The public page: running totals and the approved schools (name and town only). */
export async function kidsOverview(db) {
  const [t] = await db.query(
    `SELECT COALESCE(SUM(book_count) FILTER (WHERE status IN ('pledged', 'assigned', 'mailed', 'received')), 0)::int AS pledged,
            COALESCE(SUM(book_count) FILTER (WHERE status = 'received'), 0)::int AS delivered,
            COALESCE(SUM(book_count) FILTER (WHERE status IN ('mailed', 'received')), 0)::int AS mailed,
            count(DISTINCT member_id) FILTER (WHERE status <> 'canceled')::int AS givers,
            count(DISTINCT school_id) FILTER (WHERE status = 'received')::int AS schools_helped
       FROM kids_pledges`);
  const schools = await db.query(
    `SELECT s.id, s.name, s.city, s.state, s.ages,
            COALESCE((SELECT SUM(book_count) FROM kids_pledges p WHERE p.school_id = s.id AND p.status = 'received'), 0)::int AS books
       FROM kids_schools s WHERE s.status = 'approved' ORDER BY s.state, s.name`);
  return {
    totals: { pledged: t.pledged, mailed: t.mailed, delivered: t.delivered, givers: t.givers, schoolsHelped: t.schools_helped },
    schools: schools.map((s) => ({ id: num(s.id), name: s.name, city: s.city, state: s.state, ages: s.ages, books: s.books })),
    ages: AGES,
  };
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

/** Pledge some children's books. Staff assign it and email the mailing details. */
export async function pledgeBooks(db, memberId, body = {}, now = new Date()) {
  const count = Math.trunc(Number(body.bookCount));
  if (!(count >= 1 && count <= 200)) throw new ClubError('pledge_count');
  const ages = AGES.includes(body.ages) ? body.ages : null;
  const note = clean(body.note, 500) || null;
  let schoolId = body.schoolId ? Math.trunc(Number(body.schoolId)) : null;
  if (schoolId && !one(await db.query(`SELECT 1 FROM kids_schools WHERE id = $1 AND status = 'approved'`, [schoolId]))) schoolId = null;
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM kids_pledges WHERE member_id = $1 AND status IN ('pledged', 'assigned')`, [memberId]);
  if (n >= 3) throw new ClubError('too_many_pledges', 409);
  const r = one(await db.query(`INSERT INTO kids_pledges (member_id, book_count, ages, note, school_id, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [memberId, count, ages, note, schoolId, now]));
  return { id: num(r.id), status: 'pledged' };
}

const shapePledge = (p) => ({
  id: num(p.id), bookCount: p.book_count, ages: p.ages, note: p.note, status: p.status,
  school: p.school_name ? `${p.school_name}, ${p.school_city}, ${p.school_state}` : null,
  shipTo: ['assigned', 'mailed'].includes(p.status) ? p.ship_to : null,
  pledgedOn: day(p.created_at), assignedOn: day(p.assigned_at), mailedOn: day(p.mailed_at), receivedOn: day(p.received_at),
});
const PLEDGE_SQL = `SELECT p.*, s.name AS school_name, s.city AS school_city, s.state AS school_state
  FROM kids_pledges p LEFT JOIN kids_schools s ON s.id = p.school_id`;

export async function myPledges(db, memberId) {
  const rows = await db.query(`${PLEDGE_SQL} WHERE p.member_id = $1 ORDER BY p.created_at DESC, p.id DESC LIMIT 50`, [memberId]);
  const noms = await db.query(`SELECT name, city, state, status FROM kids_schools WHERE nominated_by = $1 ORDER BY created_at DESC LIMIT 20`, [memberId]);
  return { pledges: rows.map(shapePledge), nominations: noms.map((s) => ({ name: s.name, city: s.city, state: s.state, status: s.status })) };
}

/** The member says the box is in the mail, or takes back a pledge that hasn't gone out. */
export async function movePledge(db, memberId, pledgeId, to, now = new Date()) {
  const p = one(await db.query(`SELECT status FROM kids_pledges WHERE id = $1 AND member_id = $2`, [pledgeId, memberId]));
  if (!p) throw new ClubError('not_found', 404);
  if (to === 'mailed' && p.status === 'assigned') await db.query(`UPDATE kids_pledges SET status = 'mailed', mailed_at = $2 WHERE id = $1`, [pledgeId, now]);
  else if (to === 'canceled' && ['pledged', 'assigned'].includes(p.status)) await db.query(`UPDATE kids_pledges SET status = 'canceled' WHERE id = $1`, [pledgeId]);
  else throw new ClubError('bad_status', 409);
  return { status: to };
}

// ---------- Staff ----------

export async function kidsQueue(db) {
  const pledges = await db.query(
    `${PLEDGE_SQL.replace('SELECT p.*,', 'SELECT p.*, coalesce(m.nickname, m.first_name) AS member,')} JOIN members m ON m.id = p.member_id
      WHERE p.status IN ('pledged', 'assigned', 'mailed') ORDER BY p.status, p.created_at LIMIT 200`);
  const schools = await db.query(
    `SELECT s.*, coalesce(m.nickname, m.first_name) AS nominator FROM kids_schools s LEFT JOIN members m ON m.id = s.nominated_by
      WHERE s.status IN ('nominated', 'approved') ORDER BY s.status DESC, s.created_at LIMIT 200`);
  return {
    pledges: pledges.map((p) => ({ ...shapePledge(p), shipTo: p.ship_to, member: p.member, schoolId: num(p.school_id) })),
    schools: schools.map((s) => ({ id: num(s.id), name: s.name, city: s.city, state: s.state, why: s.why, ages: s.ages, shipTo: s.ship_to, status: s.status, nominator: s.nominator })),
  };
}

/** Approve or decline a nominated school, and keep its mailing details (staff only). */
export async function decideSchool(db, staffId, schoolId, body = {}, now = new Date()) {
  const to = body.to;
  if (!['approved', 'declined', 'closed'].includes(to)) throw new ClubError('bad_status');
  const note = clean(body.note, 300);
  if (note.length < 3) throw new ClubError('note_needed');
  const shipTo = clean(body.shipTo, 600) || null;
  const ages = clean(body.ages, 60) || null;
  const r = await db.query(`UPDATE kids_schools SET status = $2, decided_at = $3, ship_to = COALESCE($4, ship_to), ages = COALESCE($5, ages) WHERE id = $1 RETURNING name, nominated_by`,
    [schoolId, to, now, shipTo, ages]);
  if (!r.length) throw new ClubError('not_found', 404);
  await log(db, staffId, `kids_school_${to}`, num(r[0].nominated_by), r[0].name, note);
  return { status: to };
}

/**
 * Assign a pledge to an approved school or to a PBS hub, with the mailing details the member needs.
 * The member gets an email and sees the details on the Books for Kids page.
 */
export async function assignPledge(db, staffId, pledgeId, body = {}, now = new Date()) {
  const schoolId = body.schoolId ? Math.trunc(Number(body.schoolId)) : null;
  let shipTo = clean(body.shipTo, 600);
  if (schoolId) {
    const s = one(await db.query(`SELECT ship_to FROM kids_schools WHERE id = $1 AND status = 'approved'`, [schoolId]));
    if (!s) throw new ClubError('school_not_approved', 409);
    shipTo ||= s.ship_to || '';
  }
  if (shipTo.length < 10) throw new ClubError('ship_to_needed');
  const r = await db.query(
    `UPDATE kids_pledges SET status = 'assigned', school_id = $2, ship_to = $3, assigned_at = $4 WHERE id = $1 AND status IN ('pledged', 'assigned') RETURNING member_id, book_count`,
    [pledgeId, schoolId, shipTo, now]);
  if (!r.length) throw new ClubError('bad_status', 409);
  const memberId = num(r[0].member_id);
  await log(db, staffId, 'kids_pledge_assigned', memberId, `pledge ${pledgeId}`, clean(body.note, 300) || 'Assigned');
  const school = schoolId ? one(await db.query(`SELECT name FROM kids_schools WHERE id = $1`, [schoolId]))?.name : null;
  await sendEmail(db, { memberId, template: 'kids_pledge_assigned', data: { books: r[0].book_count, school, shipTo } });
  return { status: 'assigned' };
}

/** The school (or hub) says the books arrived. */
export async function pledgeReceived(db, staffId, pledgeId, body = {}, now = new Date()) {
  const r = await db.query(`UPDATE kids_pledges SET status = 'received', received_at = $2 WHERE id = $1 AND status IN ('assigned', 'mailed') RETURNING member_id, book_count`, [pledgeId, now]);
  if (!r.length) throw new ClubError('bad_status', 409);
  const memberId = num(r[0].member_id);
  await log(db, staffId, 'kids_pledge_received', memberId, `pledge ${pledgeId}`, clean(body.note, 300) || 'Arrived');
  await sendEmail(db, { memberId, template: 'kids_pledge_received', data: { books: r[0].book_count } });
  return { status: 'received' };
}
