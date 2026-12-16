// Staff Desk: Club Stories to choose, reported thank-you notes, and Meet the Staff profiles.
import { me, api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { $('[data-feel-msg]').textContent = t; };
let profiles = [];

async function stories() {
  const r = await api('admin/stories');
  if (!r.ok) return;
  $('[data-story-queue]').innerHTML = r.data.map((s) => `<li><blockquote style="margin:0">“${esc(s.body)}”</blockquote>Signed <strong>${esc(s.by)}</strong>${s.member ? ` · sent by ${esc(s.member)}` : ''} on ${esc(s.sentOn)}
    <br><button type="button" class="btn btn-primary" data-story="${s.id}" data-status="shown">Show on Home</button>
    <button type="button" class="btn btn-plain" data-story="${s.id}" data-status="not_shown">Don’t show</button></li>`).join('') || '<li>No stories waiting.</li>';
}

async function thanks() {
  const r = await api('admin/thanks');
  if (!r.ok) return;
  $('[data-thanks-queue]').innerHTML = r.data.map((n) => `<li>“${esc(n.body)}”<br>From <strong>${esc(n.from)}</strong> to <strong>${esc(n.to)}</strong>, reported ${esc(n.reportedOn)}
    <br><label for="tq-note-${n.id}" class="skip">Reason</label><input id="tq-note-${n.id}" placeholder="Reason (required)" maxlength="200">
    <button type="button" class="btn btn-primary" data-thanks="${n.id}" data-hide="true">Hide it</button>
    <button type="button" class="btn btn-plain" data-thanks="${n.id}" data-hide="false">Keep it</button></li>`).join('') || '<li>No reported notes.</li>';
}

async function staffList() {
  const r = await api('admin/staff-profiles');
  if (!r.ok) return;
  profiles = r.data;
  $('[data-profile-list]').innerHTML = profiles.map((p) => `<li><strong>${esc(p.name)}</strong>, ${esc(p.role)} (${p.kind === 'tour_guide' ? 'Tour Guide' : 'Staff'})${p.shown ? '' : ' · <em>hidden</em>'}
    <button type="button" class="btn btn-plain" data-edit-profile="${p.id}">Edit</button></li>`).join('') || '<li>No profiles yet. Add the first one below.</li>';
}

function fill(p = {}) {
  $('#pf-id').value = p.id || '';
  $('#pf-name').value = p.name || '';
  $('#pf-role').value = p.role || '';
  $('#pf-kind').value = p.kind || 'staff';
  $('#pf-since').value = p.since || '';
  $('#pf-blurb').value = p.blurb || '';
  $('#pf-fav').value = p.favorite || '';
  $('#pf-sort').value = p.sort ?? 100;
  $('#pf-shown').checked = p.shown !== false;
}

me().then((m) => {
  if (!m?.member?.isStaff || !$('[data-story-queue]')) return;
  stories(); thanks(); staffList();
  $('[data-story-queue]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-story]');
    if (!b) return;
    const r = await api(`admin/stories/${b.dataset.story}`, { method: 'POST', body: { status: b.dataset.status } });
    tell(r.ok ? (b.dataset.status === 'shown' ? 'Shown on Home and logged.' : 'Not shown, and logged.') : say(r));
    if (r.ok) stories();
  });
  $('[data-thanks-queue]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-thanks]');
    if (!b) return;
    const r = await api(`admin/thanks/${b.dataset.thanks}`, { method: 'POST', body: { hide: b.dataset.hide === 'true', note: $(`#tq-note-${b.dataset.thanks}`).value } });
    tell(r.ok ? (b.dataset.hide === 'true' ? 'Hidden and logged.' : 'Kept, and logged.') : say(r));
    if (r.ok) thanks();
  });
  $('[data-profile-list]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-profile]');
    if (!b) return;
    fill(profiles.find((p) => String(p.id) === b.dataset.editProfile));
    $('#pf-name').focus();
  });
  $('[data-pf-clear]').addEventListener('click', () => fill());
  $('[data-profile-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { id: $('#pf-id').value || undefined, name: $('#pf-name').value, role: $('#pf-role').value, kind: $('#pf-kind').value, since: $('#pf-since').value || undefined,
      blurb: $('#pf-blurb').value, favorite: $('#pf-fav').value, sort: Number($('#pf-sort').value) || 100, shown: $('#pf-shown').checked };
    const r = await api('admin/staff-profiles', { method: 'POST', body });
    tell(r.ok ? 'Profile saved and logged.' : say(r));
    if (r.ok) { fill(); staffList(); }
  });
});
