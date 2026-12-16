// Staff Desk: Books for Kids (src/server/kids.js). Schools to approve, pledges to match, arrivals.
import { api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { const m = $('[data-staff-msg]'); m.textContent = t; m.hidden = !t; };
let schools = [];

function schoolItem(s) {
  const id = `ks-${s.id}`;
  return `<li><strong>${esc(s.name)}</strong>, ${esc(s.city)}, ${esc(s.state)} · ${s.status === 'approved' ? 'Approved' : 'Nominated'}${s.nominator ? ` by ${esc(s.nominator)}` : ''}
    ${s.why ? `<br><span class="muted">${esc(s.why)}</span>` : ''}
    <form data-kids-school="${s.id}" class="kids-staff-form">
      <p><label for="${id}-ship">Mailing details (name, attention, street, city, state, ZIP)</label><br /><textarea id="${id}-ship" rows="3" maxlength="600" style="width:100%">${esc(s.shipTo || '')}</textarea></p>
      <p style="display:flex;gap:12px;flex-wrap:wrap">
        <span><label for="${id}-ages">Ages</label><br /><input id="${id}-ages" maxlength="60" value="${esc(s.ages || '')}" style="width:10em" /></span>
        <span style="flex:1;min-width:200px"><label for="${id}-note">Reason (for the log)</label><br /><input id="${id}-note" maxlength="300" style="width:100%" /></span>
      </p>
      <p style="display:flex;gap:8px;flex-wrap:wrap">${s.status === 'approved'
        ? '<button class="btn btn-primary" data-to="approved">Save details</button> <button class="btn btn-plain" data-to="closed">Stop sending here</button>'
        : '<button class="btn btn-primary" data-to="approved">Approve</button> <button class="btn btn-plain" data-to="declined">Decline</button>'}</p>
    </form></li>`;
}

function pledgeItem(p) {
  const id = `kp-${p.id}`;
  const open = ['pledged', 'assigned'].includes(p.status);
  return `<li><strong>${p.bookCount} book${p.bookCount === 1 ? '' : 's'}</strong>${p.ages ? ` · ${esc(p.ages)}` : ''} from ${esc(p.member)} · pledged ${esc(p.pledgedOn)} · <strong>${esc(p.status)}</strong>${p.school ? ` · for ${esc(p.school)}` : ''}
    ${p.note ? `<br><span class="muted">${esc(p.note)}</span>` : ''}
    ${open ? `<form data-kids-assign="${p.id}" class="kids-staff-form">
      <p><label for="${id}-school">Send to</label><br /><select id="${id}-school" data-kp-school><option value="">A PBS hub (type the address below)</option>${schools.filter((s) => s.status === 'approved').map((s) => `<option value="${s.id}"${s.id === p.schoolId ? ' selected' : ''}>${esc(s.name)}, ${esc(s.state)}</option>`).join('')}</select></p>
      <p><label for="${id}-ship">Mailing details the member will see</label><br /><textarea id="${id}-ship" rows="3" maxlength="600" style="width:100%" placeholder="Leave empty to use the school's saved details">${esc(p.shipTo || '')}</textarea></p>
      <p><button class="btn btn-primary">${p.status === 'assigned' ? 'Change and email again' : 'Assign and email the member'}</button></p>
    </form>` : ''}
    ${['assigned', 'mailed'].includes(p.status) ? `<p><button class="btn btn-plain" type="button" data-kids-arrived="${p.id}">The books arrived</button></p>` : ''}
  </li>`;
}

async function load() {
  const r = await api('admin/kids');
  if (!r.ok) { $('[data-kids-schools]').innerHTML = `<li>${esc(say(r))}</li>`; $('[data-kids-pledges]').innerHTML = ''; return; }
  schools = r.data.schools;
  $('[data-kids-schools]').innerHTML = schools.map(schoolItem).join('') || '<li>No schools yet.</li>';
  $('[data-kids-pledges]').innerHTML = r.data.pledges.map(pledgeItem).join('') || '<li>No open pledges.</li>';
}

if ($('[data-kids-schools]')) {
  load();
  document.addEventListener('submit', async (e) => {
    const sf = e.target.closest('[data-kids-school]');
    const af = e.target.closest('[data-kids-assign]');
    if (!sf && !af) return;
    e.preventDefault();
    if (sf) {
      const id = sf.dataset.kidsSchool;
      const to = e.submitter?.dataset.to || 'approved';
      const r = await api(`admin/kids/schools/${id}`, { method: 'POST', body: { to, shipTo: $(`#ks-${id}-ship`).value, ages: $(`#ks-${id}-ages`).value, note: $(`#ks-${id}-note`).value } });
      tell(r.ok ? `School ${to === 'approved' ? 'saved' : to}, and logged.` : say(r));
    } else {
      const id = af.dataset.kidsAssign;
      const r = await api(`admin/kids/pledges/${id}/assign`, { method: 'POST', body: { schoolId: $(`#kp-${id}-school`).value || undefined, shipTo: $(`#kp-${id}-ship`).value } });
      tell(r.ok ? 'Assigned. The member has an email with the mailing details.' : say(r));
    }
    await load();
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kids-arrived]');
    if (!b || !confirm('Record that these books arrived? The member gets a thank-you email.')) return;
    const r = await api(`admin/kids/pledges/${b.dataset.kidsArrived}/received`, { method: 'POST', body: {} });
    tell(r.ok ? 'Recorded, and the member has been thanked.' : say(r));
    await load();
  });
}
