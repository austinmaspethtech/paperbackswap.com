// Staff Desk: new members to review (src/server/new-members.js). One account per person.
import { api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { const m = $('[data-staff-msg]'); m.textContent = t; m.hidden = !t; };
const LOOK = (score) => (score >= 3 ? 'Look closely' : score >= 1 ? 'Worth a glance' : 'Nothing found');

function matchLine(x) {
  return `<li><strong>${esc(x.nickname || x.name)}</strong> (member ${x.id}) · ${esc(x.name)} · ${esc(x.email)}${x.place ? ` · ${esc(x.place)}` : ''} · joined ${esc(x.joinedOn || '')}${x.status !== 'active' ? ` · <strong>${esc(x.status)}</strong>` : ''}
    <br><span class="muted">${x.signs.map((s) => esc(s.words)).join(' · ')}</span></li>`;
}

function item(m) {
  const id = `nm-${m.id}`;
  return `<li data-nm="${m.id}">
    <strong>${esc(m.nickname)}</strong> (member ${m.id}) · ${esc(m.name)} · ${esc(m.email)}${m.place ? ` · ${esc(m.place)}` : ''} · joined ${esc(m.joined)} · <strong>${LOOK(m.score)}</strong>
    ${m.matches.length ? `<details${m.score >= 3 ? ' open' : ''}><summary>${m.matches.length} possible match${m.matches.length === 1 ? '' : 'es'}</summary><ul>${m.matches.map(matchLine).join('')}</ul></details>` : ''}
    <form data-nm-form="${m.id}" class="kids-staff-form">
      <p><label for="${id}-note">Note for the log</label><br /><input id="${id}-note" maxlength="500" style="width:100%" placeholder="For example: checked, no match; or: runs the school library, paying Standard" /></p>
      <p style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
        <button class="btn btn-primary" data-action="approve">Approve</button>
        <button class="btn btn-plain" data-action="exception">Approve as an exception</button>
        <span><label for="${id}-keep">Duplicate of member</label><br /><input id="${id}-keep" inputmode="numeric" style="width:7em" value="${m.matches[0]?.id || ''}" /></span>
        <span><input type="checkbox" id="${id}-move" checked /> <label for="${id}-move">Move books, wishes and balances</label></span>
        <button class="btn btn-plain" data-action="duplicate">Close as a duplicate</button>
      </p>
    </form></li>`;
}

async function load() {
  const r = await api('admin/new-members');
  if (!r.ok) { $('[data-nm-list]').innerHTML = `<li>${esc(say(r))}</li>`; return; }
  $('[data-nm-count]').textContent = r.data.waiting ? `${r.data.waiting} new account${r.data.waiting === 1 ? '' : 's'} waiting.` : 'Nobody waiting. All new accounts have been looked at.';
  $('[data-nm-list]').innerHTML = r.data.members.map(item).join('');
}

if ($('[data-nm-list]')) {
  load();
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-nm-form]');
    if (!f) return;
    e.preventDefault();
    const id = f.dataset.nmForm;
    const action = e.submitter?.dataset.action || 'approve';
    const body = { action, note: $(`#nm-${id}-note`).value };
    if (action === 'duplicate') {
      body.keepId = Number($(`#nm-${id}-keep`).value);
      body.move = $(`#nm-${id}-move`).checked;
      if (!confirm(`Close member ${id} as a duplicate of member ${body.keepId}? They’ll be signed out.`)) return;
    }
    const r = await api(`admin/new-members/${id}`, { method: 'POST', body });
    if (!r.ok) { tell(say(r)); return; }
    tell(action === 'duplicate'
      ? `Closed as a duplicate.${r.data.reopened ? ' The older account is open again.' : ''} Moved ${r.data.books} book${r.data.books === 1 ? '' : 's'}, ${r.data.wishes} wish${r.data.wishes === 1 ? '' : 'es'} and ${r.data.credits} credit${r.data.credits === 1 ? '' : 's'}.`
      : `Approved${action === 'exception' ? ' as an exception' : ''} and logged.${r.data.welcomeCredits ? ' Their Welcome Credits were added.' : ''}`);
    await load();
  });
}
