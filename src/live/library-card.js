// My Library Card on the live site: requests to answer and mail, and books on the way.
import { me, api, say, esc, when } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const btn = (id, to, label, cls = 'btn-primary') => `<button type="button" class="btn ${cls}" data-move="${id}" data-to="${to}">${label}</button>`;
const title = (x) => `<strong><em>${esc(x.title)}</em></strong> <span class="muted">by ${esc(x.author)}</span>`;
const address = (a) => [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.zip}`].filter(Boolean).map(esc).join('<br>');

const DONE = {
  accepted: 'Thank you. The address is below. Please mail it within 5 days.',
  declined: 'Got it. The Book Credit went back to them.',
  mailed: 'Marked mailed. They’ll be glad to hear it.',
  received: 'Marked received. The sender has earned their Book Credit.',
  received_with_problem: 'Marked received with a problem. The sender still gets their credit, and we’ve noted the problem.',
  canceled_by_requester: 'Your request is canceled and your Book Credit is back.',
  canceled_by_sender: 'Canceled. The Book Credit went back to them.',
};

async function render(m) {
  const r = await api('requests');
  if (!r.ok) return false;
  const { toSend, toMe } = r.data;
  $('[data-name]').textContent = m.member.nickname || m.member.firstName;
  $('[data-meta]').textContent = 'Member';
  $('[data-stamps]').innerHTML = '';
  $('[data-credits]').textContent = m.glance.credits;
  $('[data-money]').textContent = `$${(m.glance.moneyCents / 100).toFixed(2)}`;
  $('[data-granted]').textContent = '–';
  const ask = toSend.filter((x) => x.status === 'requested');
  const mail = toSend.filter((x) => x.status === 'accepted');
  $('[data-note]').textContent = ask.length
    ? `${ask[0].to} would like ${ask[0].title}. Please answer by ${when(ask[0].answerBy)}.`
    : mail.length ? `${mail[0].to} is waiting for ${mail[0].title}. Mail it by ${when(mail[0].mailBy)} and click Mailed so they know it’s coming.`
    : 'Nothing to mail today. Happy reading.';
  $('[data-live-tosend]').innerHTML = toSend.length ? toSend.map((x) => x.status === 'requested'
    ? `<li>${title(x)}<br>${esc(x.to)} asked for it on ${when(x.requestedAt)}. Please answer by ${when(x.answerBy)}.<br>${btn(x.id, 'accepted', 'I can mail it')} ${btn(x.id, 'declined', 'I can’t mail it', 'btn-plain')}</li>`
    : `<li>${title(x)}<br>Mail by <strong>${when(x.mailBy)}</strong> to:<address>${x.shipTo ? address(x.shipTo) : esc(x.to) + ' (no address on file yet)'}</address>
       <label for="trk-${x.id}">Tracking number (optional)</label> <input id="trk-${x.id}" data-trk="${x.id}" maxlength="64" /><br>${btn(x.id, 'mailed', 'Mailed')} ${btn(x.id, 'canceled_by_sender', 'I can’t mail it after all', 'btn-plain')}</li>`).join('')
    : '<li>Nothing to mail right now.</li>';
  $('[data-live-tome]').innerHTML = toMe.length ? toMe.map((x) => x.status === 'mailed'
    ? `<li>${title(x)}<br>${esc(x.from)} mailed it on ${when(x.mailedAt)}${x.tracking ? ` (tracking ${esc(x.tracking)})` : ''}. Did it arrive? One click lets them know, and they earn their credit.<br>${btn(x.id, 'received', 'Mark as received')} ${btn(x.id, 'received_with_problem', 'It arrived with a problem', 'btn-plain')}</li>`
    : `<li>${title(x)}<br>${x.status === 'requested' ? `Waiting for ${esc(x.from)} to say yes.` : `${esc(x.from)} said yes and will mail it soon.`}<br>${btn(x.id, 'canceled_by_requester', 'Cancel my request', 'btn-plain')}</li>`).join('')
    : '<li>Nothing on the way yet.</li>';
  $('[data-live-requests]').hidden = false;
  $('[data-sample-requests]').hidden = true;
  $('[data-reset]').hidden = true;
  return true;
}

me().then(async (m) => {
  if (!m || !(await render(m))) return;
  $('[data-live-requests]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-move]');
    if (!b) return;
    const { move: id, to } = b.dataset;
    if (to.startsWith('canceled') && !confirm('Cancel this swap? The Book Credit goes back to the member who asked.')) return;
    b.disabled = true;
    const tracking = document.querySelector(`[data-trk="${id}"]`)?.value || undefined;
    const r = await api(`requests/${id}`, { method: 'POST', body: { to, tracking } });
    $('[data-live-msg]').textContent = r.ok ? DONE[to] : say(r);
    const fresh = await api('me');
    if (fresh.ok) render(fresh.data);
  });
});
