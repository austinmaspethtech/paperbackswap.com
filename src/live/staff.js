// Staff Desk. The server checks staff status on every call; this page only arranges the tools.
import { me, api, say, esc, when } from '../lib/api.js';
import { STATUS, REASON, LEVEL, MEMBER_STATUS, actionWords } from '../lib/words.js';
import { shrink } from './fun.js';

const $ = (s) => document.querySelector(s);
let current = null; // member id on the record panel

function tell(text) {
  const m = $('[data-staff-msg]');
  m.textContent = text;
  m.hidden = !text;
}

const money = (c) => `${Number(c) < 0 ? '−' : ''}$${(Math.abs(Number(c)) / 100).toFixed(2)}`;
const KIND = { credit: 'Book Credits', free_swap: 'Free Swaps', money_cents: 'PBS Money' };
const SETTLE = { requested: ['expired', 'canceled_by_requester'], accepted: ['canceled_by_sender', 'canceled_by_requester', 'expired'], mailed: ['received', 'received_with_problem', 'lost'] };
const AUTO_WHY = { inactive: 'the requester had not logged in', delivered_scan: 'USPS scanned it delivered' };
const LABEL = { expired: 'Expire', canceled_by_requester: 'Cancel (for requester)', canceled_by_sender: 'Cancel (for sender)', received: 'Mark received', received_with_problem: 'Received, problem', lost: 'Mark lost', undo_auto_received: 'Undo auto-received' };
// What each settle step does, shown before staff confirm it.
const EFFECT = {
  expired: 'The requester gets their Book Credit back and the book goes back on the sender’s shelf.',
  canceled_by_requester: 'The requester gets their Book Credit back and the book goes back on the sender’s shelf.',
  canceled_by_sender: 'The requester gets their Book Credit back and the book comes off the sender’s shelf.',
  received: 'The sender earns their Book Credit and the swap is finished.',
  received_with_problem: 'The sender still earns their Book Credit, the swap is finished, and a problem report is added to Questions.',
  lost: 'The requester gets their Book Credit back. The sender does not earn one. The book comes off the shelf.',
  undo_auto_received: 'The request goes back to on its way, the sender’s Book Credit from the receipt is taken back, and the system will not mark it received again. If the sender has already spent that credit their balance goes below zero until staff adjust it or they earn more. Then settle it: received, received with a problem, or lost.',
};
const day = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

async function welcomeBackNow() {
  const r = await api('admin/welcome-back');
  if (!r.ok) return;
  const w = r.data;
  $('[data-wb-now]').textContent = w.until
    ? `The credit is given through ${day(w.until)}${w.setByStaff ? ' (set by staff)' : ' (90 days after launch)'}.`
    : 'No end date yet. It will be 90 days after launch, counted from the day the Sample data is cleared.';
}

const PHOTO_PURPOSE = { album: 'Photo Album', haul: 'Book haul', gathering: 'Gathering', arrived: 'Book arrived', dropoff: 'Drop-off', post: 'Forum post' };
async function photoQueue() {
  const r = await api('admin/photos');
  if (!r.ok) return;
  const root = document.documentElement.dataset.root;
  $('[data-photo-queue]').innerHTML = r.data.map((p) => `<li data-photo-row="${p.id}"><img src="${root}api/photos/${p.id}" alt="${esc(p.alt || 'Photo from a member')}" style="max-width:200px;height:auto;display:block">
    ${p.purpose ? `<strong>${esc(PHOTO_PURPOSE[p.purpose] || p.purpose)}</strong> · ` : ''}From <strong>${esc(p.by)}</strong>${p.topicId ? ` in <a href="${root}community/index.html?topic=${p.topicId}">topic ${p.topicId}</a>, post #${p.postId}` : ''}.${p.caption ? ` Caption: “${esc(p.caption)}”.` : ''}${p.peopleOk ? ' The member says everyone shown agreed to it.' : ''} ${p.alt ? `Described as “${esc(p.alt)}”.` : 'No description.'}
    <br><button type="button" class="btn btn-primary" data-photo="${p.id}" data-decision="approved">Approve</button>
    <label for="ph-note-${p.id}" class="skip">Reason for removing</label><input id="ph-note-${p.id}" placeholder="Reason, if removing" maxlength="200">
    <button type="button" class="btn btn-plain" data-photo="${p.id}" data-decision="removed">Remove</button></li>`).join('') || '<li>No photos waiting.</li>';
}

async function spots() {
  const r = await api('admin/spotlights');
  if (!r.ok) return;
  const c = r.data.current;
  const line = (k, v, text) => `<li><strong>${k}:</strong> ${v ? `${esc(text(v))} <span class="muted">${v.chosen ? 'chosen by staff' : 'worked out'}</span>` : '<span class="muted">nothing yet</span>'}</li>`;
  $('[data-spots]').innerHTML = [
    line('Member of the Week', c.memberOfWeek, (v) => v.nickname),
    line('Book of the Day', c.bookOfDay, (v) => v.title), line('Book of the Week', c.bookOfWeek, (v) => v.title), line('Book of the Month', c.bookOfMonth, (v) => v.title),
    line('Hot Topic', c.hotTopic, (v) => `${v.title} (topic ${v.topicId})`), line('Review of the Week', c.reviewOfWeek, (v) => `${v.by} on ${v.book?.title} (review ${v.reviewId})`),
  ].join('');
  $('[data-spot-suggest]').innerHTML = r.data.suggestions.map((m) => `<li><strong>${esc(m.nickname)}</strong> (member ${m.memberId}): ${m.mailed} mailed, ${m.received} received, ${m.reviews} reviews, ${m.helpful} helpful marks, ${m.thanks} thank yous <button type="button" class="btn btn-plain" data-pick-member="${m.memberId}" aria-label="Choose ${esc(m.nickname)}">Choose</button></li>`).join('') || '<li>No one on the Honor Roll has been active this week yet.</li>';
}

async function overview() {
  const r = await api('admin/overview');
  if (!r.ok) return;
  const o = r.data;
  $('[data-overview]').innerHTML = [
    ['Active members', o.members], ['Books on shelves', o.books_posted], ['Waiting for a yes', o.awaiting_answer],
    ['Waiting to be mailed', o.awaiting_mail], ['In the mail', o.in_the_mail], ['Auto-received, disputed, to settle', o.disputed_auto_receive || 0], ['Open Wish List offers', o.open_offers],
    ['Open questions', o.open_questions], ['PBS Money held for members', money(o.pbs_money_cents)],
  ].map(([k, v]) => `<li>${k}: <strong>${esc(v)}</strong></li>`).join('');
  const lc = await api('admin/ledger-checks');
  const last = lc.ok && lc.data[0];
  if (last) {
    $('[data-ledger-check]').innerHTML = last.ok
      ? `All balanced when checked ${esc(when(last.ranAt, true))} (numbers as of then). ${esc(last.creditsTotal)} credits on Member Cards, ${esc(last.creditsHeld)} held for books on the way, ${esc(money(last.moneyCents))} of PBS Money.`
      : `<strong>Needs a look (${esc(when(last.ranAt, true))}):</strong> ` + last.problems.map((p) => `${esc(p.about)}: ${esc(p.count)} (for example ${esc(p.examples.join(', '))})`).join('; ') + '.';
  }
}

async function record(id) {
  const r = await api(`admin/members/${id}`);
  if (!r.ok) { tell(say(r)); return; }
  current = id;
  const d = r.data;
  $('[data-rec-name]').textContent = `${d.member.name}${d.member.nickname ? ` (${d.member.nickname})` : ''}`;
  $('[data-rec-meta]').textContent = `Member #${d.member.id}${d.member.legacyId ? ` (old #${d.member.legacyId})` : ''} · ${d.member.email} · ${LEVEL[d.membership] || d.membership} · joined ${day(d.member.joinedOn)} · ${MEMBER_STATUS[d.member.status] || d.member.status}${d.member.staff ? ' · staff' : ''}`;
  $('[data-rec-balances]').innerHTML = `<strong>${d.balances.credits}</strong> Book Credits · <strong>${d.balances.freeSwaps}</strong> Free Swaps · <strong>${money(d.balances.moneyCents)}</strong> PBS Money`;
  $('[data-rec-address]').textContent = d.address ? `Mailing address: ${[d.address.line1, d.address.line2, `${d.address.city}, ${d.address.state} ${d.address.zip}`].filter(Boolean).join(', ')}` : 'No mailing address on file.';
  $('#st-status').value = d.member.status;
  $('[data-rec-requests] tbody').innerHTML = d.requests.map((q) => `<tr><td>${q.id}</td><td>${esc(q.title)}</td><td>${q.role}</td><td>${esc(STATUS[q.status] || q.status)}${q.disputed ? ' <em>(disputed: was marked received by the system, settle by hand)</em>' : ''}${q.autoReceived ? ` <em>(marked received by the system: ${esc(AUTO_WHY[q.autoReceiveReason] || '')})</em>` : ''}</td>
    <td>${(q.autoReceived ? ['undo_auto_received'] : (SETTLE[q.status] || [])).map((to) => `<button type="button" class="btn btn-plain" data-settle="${q.id}" data-to="${to}">${LABEL[to]}</button>`).join(' ') || '–'}</td></tr>`).join('') || '<tr><td colspan="5">No requests.</td></tr>';
  $('[data-rec-ledger] tbody').innerHTML = d.ledger.map((l) => `<tr><td>${when(l.at, true)}</td><td>${KIND[l.kind]}</td><td>${l.kind === 'money_cents' ? money(l.amount) : l.amount}</td><td>${esc(REASON[l.reason] || String(l.reason).replace(/_/g, ' '))}${l.requestId ? ` (request ${l.requestId})` : ''}</td></tr>`).join('') || '<tr><td colspan="4">No entries.</td></tr>';
  $('[data-rec-actions]').innerHTML = d.staffActions.map((a) => `<li>${when(a.at, true)} · ${esc(a.by)}: ${esc(actionWords(`${a.action} ${a.target || ''}`))} · “${esc(a.note)}”</li>`).join('') || '<li>None.</li>';
  $('[data-record]').hidden = false;
  document.dispatchEvent(new CustomEvent('staff:record', { detail: d })); // notes and roles: live/staff-tools.js
}

const waited = (at) => { const d = Math.floor((Date.now() - new Date(at)) / 864e5); return d >= 1 ? ` · <strong>waiting ${d} day${d === 1 ? '' : 's'}</strong>` : ''; };

async function ticketsAndLog() {
  const kind = $('[data-tk-kind]')?.value;
  const t = await api(`admin/tickets${kind ? `?kind=${kind}` : ''}`);
  if (t.ok) {
    $('[data-tickets]').innerHTML = t.data.length ? t.data.map((x) => `<div class="panel"><p>${x.kind === 'problem' ? '<span class="tag">Problem report</span> ' : ''}<strong>${esc(x.subject)}</strong> · ${when(x.at, true)}${waited(x.at)} · from ${x.memberId ? `<button type="button" class="linkish" data-open="${x.memberId}">${esc(x.replyTo)}</button>` : esc(x.replyTo)}</p>
      ${x.book ? `<p>Book: <em>${esc(x.book)}</em>, sent by ${esc(x.sender || 'another member')} (request ${x.requestId}).</p>` : ''}
      <p style="white-space:pre-line">${esc(x.body)}</p>
      <p><label for="tr-${x.id}">Reply to the member (they see it on their Help page${x.memberId ? '' : ' and by email'})</label><br><textarea id="tr-${x.id}" data-treply="${x.id}" rows="3" maxlength="5000" style="width:100%"></textarea></p>
      <p><label for="tn-${x.id}">Staff note (what you did, for the log)</label> <input id="tn-${x.id}" data-tnote="${x.id}" minlength="3" style="width:60%"></p>
      <p><button type="button" class="btn btn-primary" data-ticket="${x.id}" data-status="answered">Send reply and mark answered</button> <button type="button" class="btn btn-plain" data-ticket="${x.id}" data-status="closed">Close without reply</button>
      ${x.kind === 'problem' && x.memberId ? `<button type="button" class="btn btn-plain" data-refund="${x.memberId}" data-refund-ticket="${x.id}">Give the requester a Book Credit back</button>` : ''}</p></div>`).join('')
      : `<p>${kind === 'problem' ? 'No open problem reports.' : 'No open questions.'}</p>`;
  }
  const mo = await api('admin/market/orders');
  if (mo.ok) $('[data-market-orders]').innerHTML = mo.data.map((o) => `<li>Order ${o.id}: ${esc(o.title)} × ${o.quantity} for <button type="button" class="linkish" data-open="${o.memberId}">${esc(o.name)}</button>, ${when(o.orderedAt, true)}
    <br><span style="white-space:pre-line" class="muted">${o.shipTo ? esc(o.shipTo) : 'No mailing address on file yet.'}</span>
    <span style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
      <span><label for="mo-car-${o.id}">Carrier</label><br><select id="mo-car-${o.id}"><option>USPS</option><option>UPS</option><option>FedEx</option><option>Other</option></select></span>
      <span><label for="mo-trk-${o.id}">Tracking number (optional)</label><br><input id="mo-trk-${o.id}" maxlength="60" style="width:14em"></span>
      <span><label for="mo-note-${o.id}">Note for the log</label><br><input id="mo-note-${o.id}" maxlength="500" style="width:14em" placeholder="Shipped"></span>
      <button type="button" class="btn btn-primary" data-morder="${o.id}" data-to="shipped">Mark shipped and email them</button> <button type="button" class="btn btn-plain" data-morder="${o.id}" data-to="canceled">Cancel and refund</button></span></li>`).join('') || '<li>No orders waiting.</li>';
  const l = await api('admin/actions');
  if (l.ok) $('[data-log]').innerHTML = l.data.map((a) => `<li>${when(a.at, true)} · ${esc(a.by)}: ${esc(actionWords(`${a.action} ${a.target || ''}`))}${a.memberId ? ` (member #${a.memberId})` : ''} · “${esc(a.note)}”</li>`).join('') || '<li>Nothing yet.</li>';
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
  $('[data-tk-kind]').addEventListener('change', ticketsAndLog);

  $('[data-find]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members?q=${encodeURIComponent($('#find-q').value)}`);
    if (!r.ok) { tell(say(r)); return; }
    $('[data-results] tbody').innerHTML = r.data.map((x) => `<tr><td><button type="button" class="linkish" data-open="${x.id}">${esc(x.name)}${x.nickname ? ` (${esc(x.nickname)})` : ''}</button></td><td>${esc(x.email)}</td><td>${esc(x.status)}</td><td>${esc(day(x.joinedOn))}</td></tr>`).join('') || '<tr><td colspan="4">Nobody found.</td></tr>';
    $('[data-results]').hidden = false;
  });

  document.addEventListener('click', async (e) => {
    const open = e.target.closest('[data-open]');
    const settle = e.target.closest('[data-settle]');
    const ticket = e.target.closest('[data-ticket]');
    if (open) { await record(open.dataset.open); $('[data-record]').scrollIntoView(); }
    if (settle) {
      const box = $('[data-settle-box]');
      box.innerHTML = `<p><strong>${LABEL[settle.dataset.to]}, request ${settle.dataset.settle}.</strong> ${EFFECT[settle.dataset.to]}</p>
        <p><label for="settle-note">Reason (goes in the staff log)</label><br><input id="settle-note" minlength="3" maxlength="500" style="width:100%"></p>
        <p><button type="button" class="btn btn-primary" data-settle-go="${settle.dataset.settle}" data-to="${settle.dataset.to}">Do it</button> <button type="button" class="btn btn-plain" data-settle-cancel>Never mind</button></p>`;
      box.hidden = false;
      box.querySelector('input').focus();
    }
    if (e.target.closest('[data-settle-cancel]')) $('[data-settle-box]').hidden = true;
    const go = e.target.closest('[data-settle-go]');
    if (go) {
      const note = $('#settle-note').value;
      const r = await api(`admin/requests/${go.dataset.settleGo}`, { method: 'POST', body: { to: go.dataset.to, note } });
      tell(r.ok ? 'Done. Credits moved as the club rules say.' : say(r));
      if (r.ok) $('[data-settle-box]').hidden = true;
      await record(current); await overview(); await ticketsAndLog();
    }
    const refund = e.target.closest('[data-refund]');
    if (refund) {
      const note = $(`[data-tnote="${refund.dataset.refundTicket}"]`).value || `Problem report ${refund.dataset.refundTicket}: credit back`;
      if (!confirm('Add 1 Book Credit to the requester’s card? It goes in the staff log.')) return;
      const r = await api(`admin/members/${refund.dataset.refund}/adjust`, { method: 'POST', body: { kind: 'credit', amount: 1, note } });
      tell(r.ok ? 'Added 1 Book Credit to the requester. Your reply is still here to send.' : say(r));
      if (r.ok) { refund.disabled = true; refund.textContent = 'Book Credit given back'; }
    }
    const morder = e.target.closest('[data-morder]');
    if (morder) {
      const id = morder.dataset.morder;
      const shipped = morder.dataset.to === 'shipped';
      const note = $(`#mo-note-${id}`).value.trim() || (shipped ? 'Shipped' : '');
      if (!note) { tell('Please write why the order is canceled in its note box.'); $(`#mo-note-${id}`).focus(); return; }
      const r = await api(`admin/market/orders/${id}`, { method: 'POST', body: { to: morder.dataset.to, note, ...(shipped ? { carrier: $(`#mo-car-${id}`).value, tracking: $(`#mo-trk-${id}`).value.trim() || undefined } : {}) } });
      tell(r.ok ? 'Saved.' : say(r));
      await overview(); await ticketsAndLog();
    }
    if (ticket) {
      const reply = ticket.dataset.status === 'answered' ? $(`[data-treply="${ticket.dataset.ticket}"]`).value.trim() : '';
      if (ticket.dataset.status === 'answered' && !reply) { tell('Please write a reply first. The member will see it on their Help page.'); return; }
      const note = $(`[data-tnote="${ticket.dataset.ticket}"]`).value || (reply ? 'Replied to the member' : '');
      const r = await api(`admin/tickets/${ticket.dataset.ticket}`, { method: 'POST', body: { status: ticket.dataset.status, note, reply: reply || undefined } });
      tell(r.ok ? 'Saved.' : say(r));
      await overview(); await ticketsAndLog();
    }
  });

  $('[data-adjust]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/adjust`, { method: 'POST', body: { kind: $('#adj-kind').value, amount: $('#adj-kind').value === 'money_cents' ? Math.round(Number($('#adj-amount').value) * 100) : Number($('#adj-amount').value), note: $('#adj-note').value } });
    tell(r.ok ? 'Balance adjusted and logged.' : say(r));
    if (r.ok) { e.target.reset(); await record(current); await ticketsAndLog(); }
  });
  $('[data-status]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/status`, { method: 'POST', body: { status: $('#st-status').value, note: $('#st-note').value } });
    tell(r.ok ? 'Status saved and logged.' : say(r));
    if (r.ok) { $('#st-note').value = ''; await record(current); await ticketsAndLog(); }
  });
  $('[data-nickname]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/nickname`, { method: 'POST', body: { nickname: $('#nk-new').value, note: $('#nk-note').value } });
    tell(r.ok ? 'Nickname changed and logged.' : say(r));
    if (r.ok) { e.target.reset(); await record(current); await ticketsAndLog(); }
  });
  $('[data-grant]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`admin/members/${current}/grant`, { method: 'POST', body: { service: $('#gr-service').value, note: $('#gr-note').value } });
    tell(r.ok ? `Given until ${r.data.endsOn} and logged.` : say(r));
    if (r.ok) { e.target.reset(); await record(current); await ticketsAndLog(); }
  });
  $('[data-market-item]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api('admin/market/items', { method: 'POST', body: { title: $('#mi-title').value, author: $('#mi-author').value, isbn: $('#mi-isbn').value || undefined, kind: $('#mi-kind').value, priceCents: Math.round(Number($('#mi-price').value) * 100), stock: Number($('#mi-stock').value), blurb: $('#mi-blurb').value, note: $('#mi-note').value } });
    tell(r.ok ? 'Added to the Market and logged.' : say(r));
    if (r.ok) { e.target.reset(); await ticketsAndLog(); }
  });
  spots();
  photoQueue();
  welcomeBackNow();
  $('[data-wb-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api('admin/welcome-back', { method: 'POST', body: { until: $('#wb-until').value, note: $('#wb-note').value } });
    tell(r.ok ? 'Saved and logged.' : say(r));
    if (r.ok) { e.target.reset(); await welcomeBackNow(); await ticketsAndLog(); }
  });
  $('[data-photo-queue]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-photo]');
    if (!b) return;
    const r = await api(`admin/photos/${b.dataset.photo}`, { method: 'POST', body: { decision: b.dataset.decision, note: $(`#ph-note-${b.dataset.photo}`).value } });
    tell(r.ok ? (b.dataset.decision === 'approved' ? 'Approved. Members can see it now.' : 'Removed and logged.') : say(r));
    if (r.ok) { await photoQueue(); await ticketsAndLog(); }
  });
  $('[data-spot-photo]').addEventListener('submit', async (e) => {
    e.preventDefault();
    let data;
    try { data = await shrink($('#spp-file').files[0]); } catch { tell('That picture couldn’t be read. Try a JPEG or PNG.'); return; }
    const r = await api('admin/spotlights/photo', { method: 'POST', body: { kind: $('#spp-kind').value, data, alt: $('#spp-alt').value } });
    tell(r.ok ? 'Picture added to the spotlight and logged.' : say(r));
    if (r.ok) { e.target.reset(); await ticketsAndLog(); }
  });
  $('[data-spot-suggest]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick-member]');
    if (!b) return;
    $('#sp-kind').value = 'member_week';
    $('#sp-id').value = b.dataset.pickMember;
    $('#sp-note').focus();
  });
  const roNow = async () => {
    const r = await api('site');
    $('[data-read-only-now]').textContent = r.ok && r.data.on ? `Read-only is ON${r.data.byVariable ? ' (set by the READ_ONLY variable in Cloudflare; turn it off there)' : ''}: “${r.data.message}”` : 'Read-only is off. The club is running normally.';
  };
  roNow();
  $('[data-read-only-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const on = e.submitter?.dataset.ro === 'on';
    if (on && !confirm('Pause the whole club? Members will not be able to request, post, mail or pay until you turn it off.')) return;
    const r = await api('admin/read-only', { method: 'POST', body: { on, message: $('#ro-msg').value } });
    tell(r.ok ? (on ? 'Read-only is on and logged.' : 'Read-only is off and logged.') : say(r));
    await roNow(); await ticketsAndLog();
  });
  $('[data-sample-reset]').addEventListener('click', async (e) => {
    if (!confirm('Clear all swaps between Sample members and make a fresh set? Anything testers did with Sample swaps starts over.')) return;
    e.target.disabled = true;
    const started = Date.now();
    const tick = () => tell(`Resetting the Sample swaps… ${Math.round((Date.now() - started) / 1000)} seconds so far (it takes about 20).`);
    tick();
    const timer = setInterval(tick, 1000);
    const r = await api('admin/sample-reset', { method: 'POST', body: {} });
    clearInterval(timer);
    e.target.disabled = false;
    if (r.ok && r.data.reset) {
      const m = r.data.made;
      tell(`Fresh Sample swaps are ready: ${m.onTheWay} on the way (${m.wished} from Wish Lists), ${m.toMail} to mail, ${m.waiting} waiting for an answer, ${m.received} received, ${m.openWishes || 0} open wishes nobody can grant yet. Added to the staff log below.`);
    } else tell(r.ok ? (r.data.reason === 'sample_removed' ? 'The Sample data has been removed for the real import, so there is nothing to reset.' : 'There are no Sample members to reset.') : say(r));
    await ticketsAndLog();
  });
  $('[data-spot-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const kind = $('#sp-kind').value;
    const raw = $('#sp-id').value.trim();
    const body = { kind, note: $('#sp-note').value, ...(kind.startsWith('book_') ? { isbn: raw } : { id: Number(raw) }) };
    const r = await api('admin/spotlights', { method: 'POST', body });
    tell(r.ok ? `Chosen and logged.${r.data.credited ? ' 1 Book Credit added for Member of the Week.' : ''}` : say(r));
    if (r.ok) { e.target.reset(); await spots(); await ticketsAndLog(); }
  });
  $('[data-moderate]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api('admin/moderate', { method: 'POST', body: { kind: $('#mod-kind').value, id: Number($('#mod-id').value), hidden: $('#mod-hidden').value === 'true', note: $('#mod-note').value } });
    tell(r.ok ? 'Saved and logged.' : say(r));
    if (r.ok) { e.target.reset(); await ticketsAndLog(); }
  });
});
