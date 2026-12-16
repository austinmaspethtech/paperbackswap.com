// New members to review: one account per person, duplicate signs, staff decisions, held Welcome Credits.
import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import * as nm from '../src/server/new-members.js';
import { maybeGiveWelcomeCredits } from '../src/server/rewards.js';

const NOW = new Date('2026-12-16T15:00:00Z');
const err = (code) => expect.objectContaining({ code });
let h, staff;
beforeEach(async () => {
  h = await freshDb();
  staff = await h.member('staff');
  await h.db.query(`UPDATE members SET is_staff = true WHERE id = $1`, [staff]);
});
async function person(name, { first = 'Sample', last = name, email = `sample-${name}@example.test`, line1 = '1 Sample Lane', zip = '30301', pending = false, net = null } = {}) {
  const id = await h.member(name);
  await h.db.query(`UPDATE members SET first_name = $2, last_name = $3, email = $4, review_status = $5, join_net_hash = $6 WHERE id = $1`,
    [id, first, last, email, pending ? 'pending' : null, net]);
  await h.db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, $2, 'Sampleton', 'GA', $3)`, [id, line1, zip]);
  return id;
}

describe('new members to review', () => {
  it('finds the signs: address, similar address, name, email pattern, card, network', async () => {
    const old = await person('old', { first: 'Jane', last: 'Reader', email: 'jane.reader@example.test', line1: '12 Oak St.', net: 'n1' });
    const other = await person('other', { first: 'Pat', last: 'Else', email: 'pat@example.test', line1: '99 Far Rd', zip: '90001', net: 'n1' });
    const fresh = await person('fresh', { first: 'Jane', last: 'Reader', email: 'janereader+2@example.test', line1: '12 oak st', pending: true, net: 'n1' });
    // Both paid with one card.
    for (const [m, pi] of [[old, 'pi_a'], [fresh, 'pi_b']]) {
      await h.db.query(`INSERT INTO payments (member_id, item, price_cents, fee_cents, total_cents, method, status, provider_payment) VALUES ($1, 'credits', 500, 50, 550, 'card', 'paid', $2)`, [m, pi]);
      await h.db.query(`INSERT INTO stripe_cards (payment_intent, card_fingerprint) VALUES ($1, 'fp_same')`, [pi]);
    }
    const signs = await nm.duplicateSigns(h.db, fresh);
    expect(signs[0].id).toBe(old);
    expect(signs[0].signs.map((s) => s.key).sort()).toEqual(['email_pattern', 'same_address', 'same_card', 'same_name', 'same_network']);
    expect(signs.find((s) => s.id === other)).toMatchObject({ score: 1 }); // the network alone is weak
    const q = await nm.reviewQueue(h.db);
    expect(q.waiting).toBe(1);
    expect(q.members[0]).toMatchObject({ id: fresh, score: 11 });
  });

  it('approves after a note, once, and logs it (Welcome Credits wait while pending)', async () => {
    const m = await person('newbie', { pending: true });
    await h.db.query(`UPDATE members SET bonus_eligible = true WHERE id = $1`, [m]);
    const held = await maybeGiveWelcomeCredits(h.db, m, NOW);
    expect(held.given).toBe(false);
    await expect(nm.decideNewMember(h.db, staff, m, { action: 'approve', note: '' }, NOW)).rejects.toEqual(err('note_needed'));
    const out = await nm.decideNewMember(h.db, staff, m, { action: 'approve', note: 'Checked, no match' }, NOW);
    expect(out.status).toBe('cleared');
    await expect(nm.decideNewMember(h.db, staff, m, { action: 'approve', note: 'again' }, NOW)).rejects.toEqual(err('already_reviewed'));
    const [log] = await h.db.query(`SELECT action, note FROM staff_actions WHERE member_id = $1`, [m]);
    expect(log).toMatchObject({ action: 'new_member_cleared', note: 'Checked, no match' });
  });

  it('closes a duplicate, moves books, wishes and credits, and reopens a former member', async () => {
    const old = await person('old');
    await h.db.query(`UPDATE members SET status = 'closed', closed_at = $2 WHERE id = $1`, [old, NOW]);
    const dup = await person('dup', { pending: true });
    await h.db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'credit', 3, 'opening_balance')`, [dup]);
    const { isbn, workId } = await h.work('Sample Moved Book');
    await h.post(dup, isbn);
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, $3)`, [dup, workId, NOW]);
    await expect(nm.decideNewMember(h.db, staff, dup, { action: 'duplicate', keepId: dup, note: 'same person' }, NOW)).rejects.toEqual(err('keep_which'));
    const out = await nm.decideNewMember(h.db, staff, dup, { action: 'duplicate', keepId: old, move: true, note: 'Same person, came back' }, NOW);
    expect(out).toMatchObject({ status: 'duplicate', keptId: old, books: 1, wishes: 1, credits: 3, reopened: true });
    expect(await h.credits(old)).toMatchObject({ credits: 3 });
    expect(await h.credits(dup)).toMatchObject({ credits: 0 });
    const [d] = await h.db.query(`SELECT status, duplicate_of FROM members WHERE id = $1`, [dup]);
    expect(d.status).toBe('closed');
    expect(Number(d.duplicate_of)).toBe(old);
    const [o] = await h.db.query(`SELECT status FROM members WHERE id = $1`, [old]);
    expect(o.status).toBe('active');
  });

  it('allows an exception, like a school library account', async () => {
    const m = await person('library', { pending: true });
    expect(await nm.decideNewMember(h.db, staff, m, { action: 'exception', note: 'Runs the school library; pays Standard' }, NOW)).toMatchObject({ status: 'exception' });
  });
});
