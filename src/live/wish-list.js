// My Wish List on the live site: place in line, 48-hour offers, auto-request, hold and remove.
import { me, api, say, esc, when } from '../lib/api.js';

// "Dec 18, 12:25 PM EST": the member's own time, with the zone named.
const deadline = (iso) => `${when(iso, true)} ${new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date(iso)).find((p) => p.type === 'timeZoneName')?.value || ''}`.trim();
let rows = new Map();
let wishData = [];

// Sorting is the member's own view (kept on this device). "Place in line" is nearest first; wishes on hold go last.
const SORTS = {
  place: ['Place in line', (a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || a.title.localeCompare(b.title)],
  author: ['Author', (a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title)],
  title: ['Title', (a, b) => a.title.localeCompare(b.title)],
  added: ['Date wished (oldest first)', null],
};
const sortKey = () => { const k = localStorage.getItem('pbs-wish-sort'); return SORTS[k] ? k : 'added'; };

const $ = (s) => document.querySelector(s);
const R = () => document.documentElement.dataset.root;

function row(w) {
  const offer = w.offer
    ? `<p class="notice"><strong>A copy is yours if you want it.</strong> Answer by ${deadline(w.offer.expiresAt)}. If you don’t answer, the book comes off your Wish List.<br>
       <button type="button" class="btn btn-primary" data-offer="${w.offer.id}" data-action="accept">Yes, send it</button>
       ${w.notNowUsed ? '' : `<button type="button" class="btn btn-plain" data-offer="${w.offer.id}" data-action="not_now">Not now (keep my place, put it on hold)</button>`}
       <button type="button" class="btn btn-plain" data-offer="${w.offer.id}" data-action="decline">No thanks (remove the wish)</button></p>`
    : '';
  const place = w.onHold ? 'On hold. You keep your place for when you return.' : w.place ? `You’re #${w.place} in line.` : '';
  return `<tr><td><em>${esc(w.title)}</em><br><span class="muted">${esc(w.author)}</span>${offer}</td>
    <td>${when(w.addedOn)}</td><td>${place}</td>
    <td><label><input type="checkbox" data-auto="${w.id}" ${w.autoRequest ? 'checked' : ''} aria-label="Auto-request ${esc(w.title)}"> Auto-request</label><br>
      <label><input type="checkbox" data-hold="${w.id}" ${w.onHold ? 'checked' : ''} aria-label="Hold ${esc(w.title)}"> Hold</label><br>
      <button type="button" class="btn btn-plain" data-remove-wish="${w.id}" aria-label="Remove ${esc(w.title)}">Remove</button></td></tr>`;
}

async function render(refetch = true) {
  if (refetch) {
    const r = await api('wishes');
    if (!r.ok) return false;
    wishData = r.data;
  }
  const list = wishData.slice();
  const sk = sortKey();
  if (SORTS[sk][1]) list.sort(SORTS[sk][1]);
  if (!$('[data-wish-sort]')) $('[data-table]').insertAdjacentHTML('beforebegin', `<p><label for="wish-sort">Sort by </label><select id="wish-sort" data-wish-sort>${Object.entries(SORTS).map(([k, [label]]) => `<option value="${k}">${label}</option>`).join('')}</select></p>`);
  $('[data-wish-sort]').value = sk;
  $('[data-wish-sort]').closest('p').hidden = list.length < 2;
  rows = new Map(list.filter((w) => w.offer).map((w) => [String(w.offer.id), w]));
  $('[data-count]').textContent = `${list.length} wish${list.length === 1 ? '' : 'es'}.`;
  const offers = list.filter((w) => w.offer).length;
  const g = $('[data-granted]');
  g.hidden = !offers;
  g.textContent = offers ? `${offers === 1 ? 'A book you wished for is' : `${offers} books you wished for are`} waiting for your answer below.` : '';
  $('[data-empty]').hidden = list.length > 0;
  $('[data-table]').hidden = list.length === 0;
  $('[data-table] thead').innerHTML = '<tr><th scope="col">Book</th><th scope="col">Wished for</th><th scope="col">Place in line</th><th scope="col">Options</th></tr>';
  $('[data-table] tbody').innerHTML = list.map(row).join('');
  return true;
}

me().then(async (m) => {
  if (!m || !(await render())) return;
  const msg = $('[data-live-msg]');
  document.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-offer]');
    const rm = e.target.closest('[data-remove-wish]');
    if (o) {
      e.stopImmediatePropagation();
      o.disabled = true;
      const action = o.dataset.action;
      const r = await api(`offers/${o.dataset.offer}`, { method: 'POST', body: { action } });
      if (r.ok && action === 'accept') {
        // The full Wish Granted moment: who has it, from where, and where the copy has been.
        location.href = `${R()}wish-granted/index.html?request=${r.data.requestId}`;
        return;
      }
      msg.textContent = r.ok ? (action === 'not_now' ? 'No problem. You keep your place, and the copy goes to the next member.' : 'Removed from your Wish List. The copy goes to the next member.') : say(r);
      render();
    } else if (rm) {
      e.stopImmediatePropagation();
      const r = await api(`wishes/${rm.dataset.removeWish}`, { method: 'POST', body: { remove: true } });
      msg.textContent = r.ok ? 'Removed.' : say(r);
      render();
    }
  }, true);
  document.addEventListener('change', async (e) => {
    if (e.target.matches('[data-wish-sort]')) { localStorage.setItem('pbs-wish-sort', e.target.value); render(false); return; }
    const a = e.target.closest('[data-auto], [data-hold]');
    if (!a) return;
    const body = a.dataset.auto ? { autoRequest: a.checked } : { onHold: a.checked };
    const r = await api(`wishes/${a.dataset.auto || a.dataset.hold}`, { method: 'POST', body });
    msg.textContent = r.ok ? (a.dataset.auto ? (a.checked ? 'Auto-request is on: we’ll request it for you when a copy comes up.' : 'Auto-request is off.') : (a.checked ? 'On hold. You keep your place.' : 'Back in line at your old place.')) : say(r);
    render();
  });
});
