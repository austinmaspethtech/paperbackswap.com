// Staff Desk: Books for Schools (src/server/kids.js). Vet schools, set goals, record purchase and delivery.
import { api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { const m = $('[data-staff-msg]'); m.textContent = t; m.hidden = !t; };
const usd = (c) => `$${(c / 100).toFixed(2)}`;
const STAGE = { collecting: 'Collecting', funded: 'Goal reached: buy the books', bought: 'Books bought', delivered: 'Delivered' };

function schoolItem(s) {
  const id = `ks-${s.id}`;
  const approved = s.status === 'approved';
  return `<li><strong>${esc(s.name)}</strong>, ${esc(s.city)}, ${esc(s.state)} · ${approved ? 'Approved' : 'Nominated'}${s.nominator ? ` by ${esc(s.nominator)}` : ''}
    ${approved ? `<br><strong>${esc(STAGE[s.stage])}</strong> · ${usd(s.raisedCents)} of ${s.targetCents ? usd(s.targetCents) : 'no goal yet'}` : ''}
    ${s.why ? `<br><span class="muted">${esc(s.why)}</span>` : ''}
    <form data-kids-school="${s.id}" class="kids-staff-form">
      <p><label for="${id}-ship">Where PBS sends the new books (staff only)</label><br /><textarea id="${id}-ship" rows="3" maxlength="600" style="width:100%">${esc(s.shipTo || '')}</textarea></p>
      <p style="display:flex;gap:12px;flex-wrap:wrap">
        <span><label for="${id}-ages">Ages</label><br /><input id="${id}-ages" maxlength="60" value="${esc(s.ages || '')}" style="width:10em" /></span>
        <span><label for="${id}-goal">Goal in dollars</label><br /><input id="${id}-goal" inputmode="decimal" value="${s.targetCents ? s.targetCents / 100 : ''}" style="width:8em" /></span>
        <span style="flex:1;min-width:200px"><label for="${id}-note">Reason (for the log)</label><br /><input id="${id}-note" maxlength="300" style="width:100%" /></span>
      </p>
      <p style="display:flex;gap:8px;flex-wrap:wrap">${approved
        ? '<button class="btn btn-primary" data-to="approved">Save details</button> <button class="btn btn-plain" data-to="closed">Stop listing this school</button>'
        : '<button class="btn btn-primary" data-to="approved">Approve</button> <button class="btn btn-plain" data-to="declined">Decline</button>'}</p>
    </form>
    ${s.stage === 'funded' ? `<p><button class="btn btn-plain" type="button" data-kids-stage="${s.id}" data-to="bought">I bought the books</button></p>` : ''}
    ${s.stage === 'bought' ? `<p><button class="btn btn-plain" type="button" data-kids-stage="${s.id}" data-to="delivered">The books were delivered</button></p>` : ''}
  </li>`;
}

async function load() {
  const r = await api('admin/kids');
  if (!r.ok) { $('[data-kids-schools]').innerHTML = `<li>${esc(say(r))}</li>`; return; }
  $('[data-kids-schools]').innerHTML = r.data.schools.map(schoolItem).join('') || '<li>No schools yet.</li>';
}

if ($('[data-kids-schools]')) {
  load();
  document.addEventListener('submit', async (e) => {
    const sf = e.target.closest('[data-kids-school]');
    if (!sf) return;
    e.preventDefault();
    const id = sf.dataset.kidsSchool;
    const to = e.submitter?.dataset.to || 'approved';
    const r = await api(`admin/kids/schools/${id}`, { method: 'POST', body: { to, shipTo: $(`#ks-${id}-ship`).value, ages: $(`#ks-${id}-ages`).value, targetDollars: $(`#ks-${id}-goal`).value, note: $(`#ks-${id}-note`).value } });
    tell(r.ok ? `School ${to === 'approved' ? 'saved' : to}, and logged.` : say(r));
    await load();
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kids-stage]');
    if (!b) return;
    const note = prompt(b.dataset.to === 'bought' ? 'Note for the log (what you ordered, from where):' : 'Note for the log (how you know it arrived):');
    if (!note) return;
    const r = await api(`admin/kids/schools/${b.dataset.kidsStage}/stage`, { method: 'POST', body: { to: b.dataset.to, note } });
    tell(r.ok ? (b.dataset.to === 'delivered' ? 'Recorded. The givers have an email.' : 'Recorded.') : say(r));
    await load();
  });
}
