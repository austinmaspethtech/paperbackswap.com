// Staff Desk. The server checks staff status on every call; this page only arranges the tools.
import { me, api, say, esc, when } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
let current = null; // member id on the record panel

function tell(text) {
  const m = $('[data-staff-msg]');
  m.textContent = text;
  m.hidden = !text;
}

const money = (c) => `$${(Number(c) / 100).toFixed(2)}`;
const KIND = { credit: 'Book Credits', free_swap: 'Free Swaps', money_cents: 'PBS Money' };
const SETTLE = { requested: ['expired', 'canceled_by_requester'], accepted: ['canceled_by_sender', 'canceled_by_requester', 'expired'], mailed: ['received', 'received_with_problem', 'lost'] };
const LABEL = { expired: 'Expire', canceled_by_requester: 'Cancel (for requester)', canceled_by_sender: 'Cancel (for sender)', received: 'Mark received', received_with_problem: 'Received, problem', lost: 'Mark lost' };

async function overview() {
  const r = await api('admin/overview');
  if (!r.ok) return;
  const o = r.data;
  $('[data-overview]').innerHTML = [
    ['Active members', o.members], ['Books on shelves', o.books_posted], ['Waiting for a yes', o.awaiting_answer],
    ['Waiting to be mailed', o.awaiting_mail], ['In the mail', o.in_the_mail], ['Open Wish List offers', o.open_offers],
    ['Open questions', o.open_questions], ['PBS Money held for members', money(o.pbs_money_cents)],
  ].map(([k, v]) => `<li>${k}: <strong>${esc(v)}</strong></li>`).join('');
}

async function record(id) {
  const r = await api(`admin/members/${id}`);
  if (!r.ok) { tell(say(r)); return; }
  current = id;
  const d = r.data;
  $('[data-rec-name]').textContent = `${d.member.name}${d.member.nickname ? ` (${d.member.nickname})` : ''}`;
  $('[data-rec-meta]').textContent = `Member #${d.member.id}${d.member.legacyId ? ` (old #${d.member.legacyId})` : ''} · ${d.member.email} · ${d.membership} · joined ${d.member.joinedOn} · ${d.member.status}${d.member.staff ? ' · staff' : ''}`;
  $('[data-rec-balances]').innerHTML = `<strong>${d.balances.credits}</strong> Book Credits · <strong>${d.balances.freeSwaps}</strong> Free Swaps · <strong>${money(d.balances.moneyCents)}</strong> PBS Money`;
  $('[data-rec-address]').textContent = d.address ? `Mailing address: ${[d.address.line1, d.address.line2, `${d.address.city}, ${d.address.state} ${d.address.zip}`].filter(Boolean).join(', ')}` : 'No mailing address on file.';
  $('#st-status').value = d.member.status;
  $('[data-rec-requests] tbody').innerHTML = d.requests.map((q) => `<tr><td>${q.id}</td><td>${esc(q.title)}</td><td>${q.role}</td><td>${esc(q.status)}</td>
    <td>${(SETTLE[q.status] || []).map((to) => `<button type="button" class="btn btn-plain" data-settle="${q.id}" data-to="${to}">${LABEL[to]}</button>`).join(' ') || '–'}</td></tr>`).join('') || '<tr><td colspan="5">No requests.</td></tr>';
  $('[data-rec-ledger] tbody').innerHTML = d.ledger.map((l) => `<tr><td>${when(l.at, true)}</td><td>${KIND[l.kind]}</td><td>${l.kind === 'money_cents' ? money(l.amount) : l.amount}</td><td>${esc(l.reason)}${l.requestId ? ` (request ${l.requestId})` : ''}</td></tr>`).join('') || '<tr><td colspan="4">No entries.</td></tr>';
  $('[data-rec-actions]').innerHTML = d.staffActions.map((a) => `<li>${when(a.at, true)} · ${esc(a.by)}: ${esc(a.action)} ${esc(a.target || '')} · “${esc(a.note)}”</li>`).join('') || '<li>None.</li>';
  $('[data-record]').hidden = false;
}

async function ticketsAndLog() {
  const t = await api('admin/tickets');
  if (t.ok) {
    $('[data-tickets]').innerHTML = t.data.length ? t.data.map((x) => `<div class="panel"><p><strong>${esc(x.subject)}</strong> · ${when(x.at, true)} · from ${x.memberId ? `<button type="button" class="linkish" data-open="${x.memberId}">${esc(x.replyTo)}</button>` : esc(x.replyTo)}</p>
      <p style="white-space:pre-line">${esc(x.body)}</p>
      <p><label for="tn-${x.id}">Note (what you did)</label> <input id="tn-${x.id}" data-tnote="${x.id}" minlength="3" style="width:60%"> <button type="button" class="btn btn-plain" data-ticket="${x.id}" data-status="answered">Mark answered</button> <button type="button" class="btn btn-plain" data-ticket="${x.id}" data-status="closed">Close</button></p></div>`).join('')
      : '<p>No open questions.</p>';
  }
  const mo = await api('admin/market/orders');
  if (mo.ok) $('[data-market-orders]').innerHTML = mo.data.map((o) => `<li>Order ${o.id}: ${esc(o.title)} × ${o.quantity} for <button type="button" class="linkish" data-open="${o.memberId}">${esc(o.name)}</button>, ${when(o.orderedAt, true)}
    <button type="button" class="btn btn-plain" data-morder="${o.id}" data-to="shipped">Mark shipped</button> <button type="button" class="btn btn-plain" data-morder="${o.id}" data-to="canceled">Cancel and refund</button></li>`).join('') || '<li>No orders waiting.</li>';
  const l = await api('admin/actions');
  if (l.ok) $('[data-log]').innerHTML = l.data.map((a) => `<li>${when(a.at, true)} · ${esc(a.by)}: ${esc(a.action)} ${esc(a.target || '')}${a.memberId ? ` (member #${a.memberId})` : ''} · “${esc(a.note)}”</li>`).join('') || '<li>Nothing yet.</li>';
}

me().then(async (m) => {
  if (!m || !m.member.isStaff) {
    $('[data-gate]').textContent = m ? 'This page is for PaperBackSwap staff.' : 'Please sign in with a staff account to use the Staff Desk.';
    return;
  }
  $('[data-gate]').hidden = true;
  $('[data-staff]').hidden = false;
  await overview();
  await ticketsAndLog();

  $('[data-find]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members?q=${encodeURIComponent($('#find-q').value)}`);
    if (!r.ok) { tell(say(r)); return; }
    $('[data-results] tbody').innerHTML = r.data.map((x) => `<tr><td><button type="button" class="linkish" data-open="${x.id}">${esc(x.name)}${x.nickname ? ` (${esc(x.nickname)})` : ''}</button></td><td>${esc(x.email)}</td><td>${esc(x.status)}</td><td>${esc(x.joinedOn)}</td></tr>`).join('') || '<tr><td colspan="4">Nobody found.</td></tr>';
    $('[data-results]').hidden = false;
  });

  document.addEventListener('click', async (e) => {
    const open = e.target.closest('[data-open]');
    const settle = e.target.closest('[data-settle]');
    const ticket = e.target.closest('[data-ticket]');
    if (open) { await record(open.dataset.open); $('[data-record]').scrollIntoView(); }
    if (settle) {
      const note = prompt(`Reason for “${LABEL[settle.dataset.to]}” on request ${settle.dataset.settle}:`);
      if (!note) return;
      const r = await api(`admin/requests/${settle.dataset.settle}`, { method: 'POST', body: { to: settle.dataset.to, note } });
      tell(r.ok ? 'Request settled. Credits moved as the club rules say.' : say(r));
      await record(current); await overview(); await ticketsAndLog();
    }
    const morder = e.target.closest('[data-morder]');
    if (morder) {
      const note = prompt(`Reason for marking order ${morder.dataset.morder} ${morder.dataset.to}:`);
      if (!note) return;
      const r = await api(`admin/market/orders/${morder.dataset.morder}`, { method: 'POST', body: { to: morder.dataset.to, note } });
      tell(r.ok ? 'Saved.' : say(r));
      await overview(); await ticketsAndLog();
    }
    if (ticket) {
      const note = $(`[data-tnote="${ticket.dataset.ticket}"]`).value;
      const r = await api(`admin/tickets/${ticket.dataset.ticket}`, { method: 'POST', body: { status: ticket.dataset.status, note } });
      tell(r.ok ? 'Saved.' : say(r));
      await overview(); await ticketsAndLog();
    }
  });

  $('[data-adjust]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/adjust`, { method: 'POST', body: { kind: $('#adj-kind').value, amount: Number($('#adj-amount').value), note: $('#adj-note').value } });
    tell(r.ok ? 'Balance adjusted and logged.' : say(r));
    if (r.ok) { e.target.reset(); await record(current); await ticketsAndLog(); }
  });
  $('[data-status]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/status`, { method: 'POST', body: { status: $('#st-status').value, note: $('#st-note').value } });
    tell(r.ok ? 'Status saved and logged.' : say(r));
    if (r.ok) { $('#st-note').value = ''; await record(current); await ticketsAndLog(); }
  });
  $('[data-grant]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/grant`, { method: 'POST', body: { service: $('#gr-service').value, note: $('#gr-note').value } });
    tell(r.ok ? `Given until ${r.data.endsOn} and logged.` : say(r));
    if (r.ok) { e.target.reset(); await record(current); await ticketsAndLog(); }
  });
  $('[data-market-item]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api('admin/market/items', { method: 'POST', body: { title: $('#mi-title').value, author: $('#mi-author').value, isbn: $('#mi-isbn').value || undefined, kind: $('#mi-kind').value, priceCents: Number($('#mi-price').value), stock: Number($('#mi-stock').value), blurb: $('#mi-blurb').value, note: $('#mi-note').value } });
    tell(r.ok ? 'Added to the Market and logged.' : say(r));
    if (r.ok) { e.target.reset(); await ticketsAndLog(); }
  });
  $('[data-moderate]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api('admin/moderate', { method: 'POST', body: { kind: $('#mod-kind').value, id: Number($('#mod-id').value), hidden: $('#mod-hidden').value === 'true', note: $('#mod-note').value } });
    tell(r.ok ? 'Saved and logged.' : say(r));
    if (r.ok) { e.target.reset(); await ticketsAndLog(); }
  });
});
