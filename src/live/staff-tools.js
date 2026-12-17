// Staff Desk (C28): notes and volunteer roles on a member's record, the Box-O-Books desk,
// the volunteers list and the reports. Server side: src/server/staff-tools.js.
import { api, say, esc, when } from '../lib/api.js';
import { actionWords } from '../lib/words.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { const m = $('[data-staff-msg]'); m.textContent = t; m.hidden = !t; };
const money = (c) => `${Number(c) < 0 ? '−' : ''}$${(Math.abs(Number(c || 0)) / 100).toFixed(2)}`;
const longDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const monthName = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
const ITEM = { standard: 'Standard memberships', limited: 'Limited memberships', upgrade: 'Upgrades', credits: 'Book Credits', money: 'PBS Money top-ups', box_o_books: 'Box-O-Books', book_journal: 'Book Journal', gift: 'Gift certificates' };
const OUTCOME = { requested: 'Waiting for an answer', accepted: 'Accepted, not mailed yet', mailed: 'In the mail', received: 'Received', received_with_problem: 'Received with a problem', declined: 'Declined', canceled: 'Canceled', expired: 'Expired', lost: 'Lost in the mail' };
let memberId = null;

function notesList(notes) {
  $('[data-rec-notes]').innerHTML = notes.map((n) => `<li>${n.pinned ? '<span class="tag">Pinned</span> ' : ''}<span style="white-space:pre-line">${esc(n.body)}</span>
    <br><span class="muted">${esc(n.by)}, ${when(n.at, true)}</span> <button type="button" class="btn btn-plain" data-note-remove="${n.id}" aria-label="Remove the note from ${when(n.at, true)}">Remove</button></li>`).join('') || '<li class="muted">No notes yet.</li>';
}

document.addEventListener('staff:record', (e) => {
  const d = e.detail;
  memberId = d.member.id;
  notesList(d.notes || []);
  for (const box of document.querySelectorAll('[data-role]')) box.checked = (d.roles || []).includes(box.dataset.role);
  $('#role-note').value = '';
});

async function reload() {
  const r = await api(`admin/members/${memberId}`);
  if (!r.ok) return;
  document.dispatchEvent(new CustomEvent('staff:record', { detail: r.data }));
  // The member's own staff log, so a role change shows straight away.
  $('[data-rec-actions]').innerHTML = r.data.staffActions.map((a) => `<li>${when(a.at, true)} · ${esc(a.by)}: ${esc(actionWords(`${a.action} ${a.target || ''}`))} · “${esc(a.note)}”</li>`).join('') || '<li>None.</li>';
}

async function volunteers() {
  const r = await api('admin/volunteers');
  if (!r.ok) return;
  $('[data-volunteers]').innerHTML = r.data.map((v) => `<li><strong>${esc(v.nickname)}</strong> (member ${v.memberId}): ${esc(v.name)}, since ${longDay(v.since)}</li>`).join('') || '<li>No volunteers yet.</li>';
}

async function boxDesk() {
  const r = await api('admin/box-desk');
  if (!r.ok) { $('[data-box-desk]').textContent = say(r); return; }
  const { waiting, matches, quiet } = r.data;
  $('[data-box-desk]').innerHTML = `
    <h3>Possible matches</h3>
    <ul class="req-list">${matches.map((m) => `<li>“${esc(m.a.title)}” (${esc(m.a.by)}) and “${esc(m.b.title)}” (${esc(m.b.by)})
      <button type="button" class="btn btn-plain" data-box-match="${m.a.id}" data-with="${m.b.id}">Email both about each other</button></li>`).join('') || '<li class="muted">No two waiting boxes to pair right now.</li>'}</ul>
    <h3>Trades gone quiet</h3>
    <ul class="req-list">${quiet.map((t) => `<li>“${esc(t.listing)}”: ${esc(t.owner)} and ${esc(t.offerer)}, ${t.status === 'offered' ? 'offer not answered' : `accepted; ${t.ownerMailed ? '' : `${esc(t.owner)} hasn’t mailed`}${!t.ownerMailed && !t.offererMailed ? ' and ' : ''}${t.offererMailed ? '' : `${esc(t.offerer)} hasn’t mailed`}`} (${t.days} days)${t.nudged ? `, last checked in ${esc(t.nudged)}` : ''}
      <br><label for="bn-${t.id}">Note to add (optional)</label> <input id="bn-${t.id}" maxlength="500" style="width:16em"> <button type="button" class="btn btn-plain" data-box-nudge="${t.id}">Check in by email</button></li>`).join('') || '<li class="muted">No quiet trades.</li>'}</ul>
    <h3>Boxes waiting for an offer</h3>
    <ul>${waiting.map((w) => `<li>“${esc(w.title)}”, ${w.books} books, by ${esc(w.by)}: ${w.days} day${w.days === 1 ? '' : 's'}</li>`).join('') || '<li class="muted">None.</li>'}</ul>`;
}

async function reports() {
  const r = await api('admin/reports');
  if (!r.ok) { $('[data-reports]').textContent = say(r); return; }
  const d = r.data;
  const pct = (n) => `${n}%`;
  $('[data-reports]').innerHTML = `
    <h3>Money in, last 30 days</h3>
    <div class="table-scroll"><table><thead><tr><th scope="col">What</th><th scope="col">How many</th><th scope="col">Total</th></tr></thead><tbody>
      ${d.revenue30.lines.map((l) => `<tr><td>${esc(ITEM[l.item] || l.item)}</td><td>${l.count}</td><td>${money(l.cents)}</td></tr>`).join('') || '<tr><td colspan="3">Nothing yet.</td></tr>'}
      <tr><th scope="row">All card payments</th><td></td><td><strong>${money(d.revenue30.totalCents)}</strong></td></tr>
    </tbody></table></div>
    <p>Refunded in the last 30 days: ${d.revenue30.refunds.count} (${money(d.revenue30.refunds.cents)}). PBS Money spent at the Kiosk isn’t counted again here.</p>
    <h3>What the club holds for members</h3>
    <p><strong>${money(d.held.moneyCents)}</strong> PBS Money · <strong>${d.held.credits}</strong> Book Credits · <strong>${d.held.freeSwaps}</strong> Free Swaps</p>
    <h3>How requests turned out (requested in the last 90 days)</h3>
    <div class="table-scroll"><table><thead><tr><th scope="col">Now</th><th scope="col">Requests</th><th scope="col">Share</th></tr></thead><tbody>
      ${d.outcomes90.lines.map((l) => `<tr><td>${esc(OUTCOME[l.status] || l.status)}</td><td>${l.count}</td><td>${pct(l.share)}</td></tr>`).join('') || '<tr><td colspan="3">No requests yet.</td></tr>'}
    </tbody></table></div>
    <p>${d.mailDays == null ? '' : `Books take <strong>${d.mailDays}</strong> days on average from mailed to received. `}Swaps finished by month: ${d.swapsByMonth.map((m) => `${monthName(m.month)}: ${m.count}`).join(' · ') || 'none yet'}.</p>
    <h3>The last 30 days</h3>
    <p>${d.club30.newMembers} new members · ${d.club30.booksPosted} books posted · ${d.club30.wishes} wishes on Wish Lists now · ${d.club30.openProblems} open problem reports</p>
    <p class="muted">As of ${when(d.asOf, true)}.</p>`;
}

document.addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-note-remove]');
  if (rm) {
    const r = await api(`admin/notes/${rm.dataset.noteRemove}/remove`, { method: 'POST', body: {} });
    tell(r.ok ? 'Note removed.' : say(r));
    if (r.ok) await reload();
    return;
  }
  const match = e.target.closest('[data-box-match]');
  if (match) {
    match.disabled = true;
    const r = await api('admin/box-match', { method: 'POST', body: { a: Number(match.dataset.boxMatch), b: Number(match.dataset.with) } });
    tell(r.ok ? 'Both members got an email about the other’s box.' : say(r));
    if (!r.ok) match.disabled = false;
    return;
  }
  const nudge = e.target.closest('[data-box-nudge]');
  if (nudge) {
    nudge.disabled = true;
    const id = nudge.dataset.boxNudge;
    const r = await api(`admin/box-trades/${id}/nudge`, { method: 'POST', body: { note: $(`#bn-${id}`).value.trim() || undefined } });
    tell(r.ok ? `Emailed ${r.data.sent === 1 ? 'the member' : 'both members'}.` : say(r));
    if (r.ok) await boxDesk(); else nudge.disabled = false;
  }
});

$('[data-note-form]')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await api(`admin/members/${memberId}/notes`, { method: 'POST', body: { body: $('#note-body').value, pinned: $('#note-pin').checked } });
  tell(r.ok ? 'Note saved.' : say(r));
  if (r.ok) { e.target.reset(); await reload(); }
});

$('[data-role-form]')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const rec = await api(`admin/members/${memberId}`);
  if (!rec.ok) { tell(say(rec)); return; }
  const had = new Set(rec.data.roles || []);
  const note = $('#role-note').value.trim();
  const changes = [...document.querySelectorAll('[data-role]')].filter((b) => b.checked !== had.has(b.dataset.role));
  if (!changes.length) { tell('No changes to save.'); return; }
  if (note.length < 3) { tell('Please write a reason for the staff log.'); $('#role-note').focus(); return; }
  for (const b of changes) {
    const r = await api(`admin/members/${memberId}/role`, { method: 'POST', body: { role: b.dataset.role, on: b.checked, note } });
    if (!r.ok) { tell(say(r)); return; }
  }
  tell('Roles saved and logged.');
  await reload();
  await volunteers();
});

// Load the desk sections once staff.js has shown the page.
const start = () => { if (!$('[data-staff]').hidden) { boxDesk(); volunteers(); reports(); return true; } return false; };
if (!start()) {
  const watch = new MutationObserver(() => { if (start()) watch.disconnect(); });
  watch.observe($('[data-staff]'), { attributes: true, attributeFilter: ['hidden'] });
}
