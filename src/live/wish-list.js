// My Wish List on the live site: place in line, 48-hour offers, auto-request, hold and remove.
import { me, api, say, esc, when } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const R = () => document.documentElement.dataset.root;

function row(w) {
  const offer = w.offer
    ? `<p class="notice"><strong>A copy is yours if you want it.</strong> Answer by ${when(w.offer.expiresAt, true)}.<br>
       <button type="button" class="btn btn-primary" data-offer="${w.offer.id}" data-action="accept">Yes, send it</button>
       ${w.notNowUsed ? '' : `<button type="button" class="btn btn-plain" data-offer="${w.offer.id}" data-action="not_now">Not now (keep my place)</button>`}
       <button type="button" class="btn btn-plain" data-offer="${w.offer.id}" data-action="decline">No thanks (remove the wish)</button></p>`
    : '';
  const place = w.onHold ? 'On hold. You keep your place for when you return.' : w.place ? `You’re #${w.place} in line.` : '';
  return `<tr><td><em>${esc(w.title)}</em><br><span class="muted">${esc(w.author)}</span>${offer}</td>
    <td>${when(w.addedOn)}</td><td>${place}</td>
    <td><label><input type="checkbox" data-auto="${w.id}" ${w.autoRequest ? 'checked' : ''}> Auto-request</label><br>
      <label><input type="checkbox" data-hold="${w.id}" ${w.onHold ? 'checked' : ''}> Hold</label><br>
      <button type="button" class="btn btn-plain" data-remove-wish="${w.id}">Remove</button></td></tr>`;
}

async function render() {
  const r = await api('wishes');
  if (!r.ok) return false;
  const list = r.data;
  $('[data-count]').textContent = `${list.length} wish${list.length === 1 ? '' : 'es'}.`;
  const offers = list.filter((w) => w.offer).length;
  const g = $('[data-granted]');
  g.hidden = !offers;
  g.textContent = offers ? `${offers === 1 ? 'A book you wished for is' : `${offers} books you wished for are`} waiting for your answer below.` : '';
  $('[data-empty]').hidden = list.length > 0;
  $('[data-table]').hidden = list.length === 0;
  $('[data-table] thead').innerHTML = '<tr><th scope="col">Book</th><th scope="col">Wished for</th><th scope="col">Place in line</th><th scope="col">Options</th></tr>';
  $('[data-table] tbody').innerHTML = list.map(row).join('');
  $('[data-grant]').hidden = true;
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
        msg.innerHTML = `<strong>Wish granted!</strong> It’s requested, and the member who has it has 4 days to say yes. <a href="${R()}library-card/index.html">See it on your Library Card</a>`;
        render();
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
    const a = e.target.closest('[data-auto], [data-hold]');
    if (!a) return;
    const body = a.dataset.auto ? { autoRequest: a.checked } : { onHold: a.checked };
    const r = await api(`wishes/${a.dataset.auto || a.dataset.hold}`, { method: 'POST', body });
    msg.textContent = r.ok ? (a.dataset.auto ? (a.checked ? 'Auto-request is on: we’ll request it for you when a copy comes up.' : 'Auto-request is off.') : (a.checked ? 'On hold. You keep your place.' : 'Back in line at your old place.')) : say(r);
    render();
  });
});
