// My Member Card on the real site: requests to answer and mail, books mailed and on the way.
import { me, api, say, esc, when, onMe, isLive } from '../lib/api.js';
import { MEMBERSHIPS } from '../lib/rules.js';
import { stampHtml } from '../lib/passport.js';
import { memberMapHtml, wirePinMap } from '../lib/pinmap.js';
import { thanksForm, wireThanksForm } from './thanks.js';

const $ = (s) => document.querySelector(s);
const btn = (id, to, label, book, cls = 'btn-primary') =>
  `<button type="button" class="btn ${cls}" data-move="${id}" data-to="${to}" aria-label="${esc(label)}: ${esc(book)}">${esc(label)}</button>`;
const title = (x) => `<strong><em>${esc(x.title)}</em></strong> <span class="muted">by ${esc(x.author)}</span>`;
const address = (a) => [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.zip}`].filter(Boolean).map(esc).join('<br>');

// What went wrong with a book that arrived (matches PROBLEMS in src/server/club.js).
const PROBLEMS = [
  ['damaged', 'Damaged in the mail'],
  ['condition', 'Not in the condition the club asks for'],
  ['wrong_book', 'Wrong book or edition'],
  ['odor', 'Smoke, pet or musty smell'],
  ['pages', 'Missing or loose pages'],
  ['other', 'Something else'],
];

// Thank-you lines, in the Librarian's voice, naming the other member.
const DONE = {
  accepted: (x) => `Thank you. Open ${x.to}’s address below when you’re ready to mail it, by ${when(x.mailBy) || 'the date shown'}.`,
  declined: (x) => `Got it. ${x.to}’s Book Credit has gone back to them, and the next member in line will be offered a copy.`,
  mailed: (x) => `Thank you. ${x.to} has been told it’s on the way. ${x.instantCredit ? 'Your Book Credit is on your card already: that’s Instant Credit.' : 'You’ll earn your Book Credit when it arrives.'}`,
  received: (x) => `Lovely. ${x.from} thanks you, and has earned their Book Credit.`,
  received_with_problem: () => `Thank you for telling us. The team will look into it and write back on your Help page.`,
  canceled_by_requester: () => `Your request is canceled, and your Book Credit is back on your card.`,
  canceled_by_sender: (x) => `Canceled. ${x.to}’s Book Credit has gone back to them.`,
  asked: (x) => `Canceled. ${x.to}’s Book Credit has gone back to them, and the book is still on your Bookshelf.${x.printedPostage ? ' You printed postage for this one, and we can’t cancel printed postage for you. Please ask the team for a postage refund on the Help page.' : ''}`,
};
const ASK = {
  canceled_by_requester: (x) => `Cancel your request for ${x.title}? Your Book Credit comes back to you.`,
  canceled_by_sender: (x) => `Cancel this swap? ${x.to} gets their Book Credit back, and the book comes off your Bookshelf.`,
  asked: (x) => `Cancel because ${x.to} asked you to? ${x.to}’s Book Credit goes back to them and the book stays on your Bookshelf.${x.printedPostage ? ' You printed postage for it. Members can’t cancel printed postage, so you will need to ask the team for the postage refund.' : ''}`,
  declined: (x) => `Say no to ${x.to}? Their Book Credit goes back to them, and the book stays on your Bookshelf.`,
};

let rows = new Map();

function note(toSend, toMe) {
  const ask = toSend.filter((x) => x.status === 'requested');
  const mail = toSend.filter((x) => x.status === 'accepted');
  const coming = toMe.filter((x) => x.status === 'mailed');
  const more = (n, what) => (n > 1 ? ` You have ${n} ${what} in all; they’re listed below.` : '');
  if (ask.length) return `${ask[0].to} would like ${ask[0].title}. Please answer by ${when(ask[0].answerBy)}.${more(ask.length, 'requests to answer')}${mail.length ? ` And ${mail.length === 1 ? 'a book is' : `${mail.length} books are`} waiting to be mailed.` : ''}`;
  if (mail.length) return `${mail[0].to} is waiting for ${mail[0].title}. Mail it by ${when(mail[0].mailBy)} and click Mailed so they know it’s coming.${more(mail.length, 'books to mail')}`;
  if (coming.length) return `Nothing to mail today. ${coming[0].title} is on its way to you from ${coming[0].from}.`;
  if (toMe.length) return `Nothing to mail today. ${toMe[0].from} has your request for ${toMe[0].title}.`;
  return 'Nothing to mail today. Happy reading.';
}

const R = () => document.documentElement.dataset.root;
const msgLink = (x, who) => `<a href="${R()}messages/index.html?request=${x.id}&book=${encodeURIComponent(x.title)}&who=${encodeURIComponent(who)}">Send ${esc(who)} a message</a>`;
const noteFrom = (who, text) => (text ? `<br><span class="tag">Note</span> ${esc(who)}: “${esc(text)}”` : '');
const wants = (x) => (x.wants && (x.wants.wants.length || x.wants.note))
  ? `<br><span class="tag">Requestor Conditions</span> ${esc(x.to)} asks for books from ${esc(x.wants.wants.join(' and ') || 'any home')}${x.wants.note ? `: “${esc(x.wants.note)}”` : ''}. If your home doesn’t fit, it’s fine to say you can’t mail it.` : '';

const askedBtn = (x) => `<button type="button" class="btn btn-plain" data-asked-cancel="${x.id}" aria-label="${esc(x.to)} asked me to cancel: ${esc(x.title)}">${esc(x.to)} asked me to cancel this</button>`;
// Books a member asked for together in the first hour show as one request.
// Staff to-do #3: the same member asked for several books one at a time, so say so; one parcel and one label saves a fee.
let askedBy = {};
const alsoNote = (x) => (askedBy[x.to] > 1 ? `<p class="notice" role="note"><strong>${esc(x.to)} has ${askedBy[x.to]} requests open with you.</strong> If you say yes to more than one, you can mail them in one package and print one label.</p>` : '');
const senderRow = (x) => senderItem(x).replace(/<\/li>$/, `${alsoNote(x)}</li>`);
function sendList(toSend) {
  askedBy = {};
  const people = {};
  for (const x of toSend) if (x.status === 'requested' || x.status === 'accepted') (people[x.to] ||= new Set()).add(x.bundleId);
  for (const [name, ids] of Object.entries(people)) askedBy[name] = ids.size;
  const size = {};
  for (const x of toSend) size[x.bundleId] = (size[x.bundleId] || 0) + 1;
  const done = new Set();
  return toSend.map((x) => {
    if (size[x.bundleId] < 2) return senderRow(x);
    if (done.has(x.bundleId)) return '';
    done.add(x.bundleId);
    const all = toSend.filter((y) => y.bundleId === x.bundleId);
    return `<li><strong>${esc(x.to)} asked for ${all.length} books at once.</strong> Each one is listed below.<ul class="req-list">${all.map(senderItem).join('')}</ul></li>`;
  }).join('');
}

function senderItem(x) {
  if (x.status === 'requested') {
    return `<li>${title(x)}<br>${esc(x.to)} asked for it on ${when(x.requestedAt)}. Please answer by ${when(x.answerBy)}.${noteFrom(x.to, x.requesterNote)}${wants(x)}<br>
      ${btn(x.id, 'accepted', 'I can mail it', x.title)} ${btn(x.id, 'declined', 'I can’t mail it', x.title, 'btn-plain')} ${askedBtn(x)}</li>`;
  }
  if (x.status === 'accepted') {
    return `<li>${title(x)}<br>Mail by <strong>${when(x.mailBy)}</strong> to:${x.addressHidden ? `<br><button type="button" class="btn btn-plain" data-show-address="${x.id}">Show ${esc(x.to)}’s address</button> <span class="muted">Once you open it, ${esc(x.to)} can no longer cancel this request.</span>` : `<address>${x.shipTo ? address(x.shipTo) : esc(x.to) + ' (no address on file yet)'}</address>`}
${noteFrom(x.to, x.requesterNote)}<br>
      <label for="trk-${x.id}">Tracking number (optional)</label> <input id="trk-${x.id}" data-trk="${x.id}" maxlength="64" /><br>
      <label for="mn-${x.id}">A note for ${esc(x.to)} (optional)</label><br><input id="mn-${x.id}" data-mail-note="${x.id}" maxlength="500" style="width:100%" /><br>
      ${btn(x.id, 'mailed', 'Mailed', x.title)} ${btn(x.id, 'canceled_by_sender', 'I can’t mail it after all', x.title, 'btn-plain')} ${askedBtn(x)}<br>
      <a href="${R()}wrapper/index.html?request=${x.id}">Print the Wrapper (address sheet)</a> · <a href="${R()}postage/index.html?request=${x.id}">Printable Postage</a> · <a href="${R()}help/index.html#wrap">How to wrap a book</a> · ${msgLink(x, x.to)}${wants(x)}</li>`;
  }
  return `<li>${title(x)}<br>Mailed ${when(x.mailedAt)}${x.tracking ? ` (tracking ${esc(x.tracking)})` : ''}. Waiting for ${esc(x.to)} to say it arrived. ${x.instantCredit ? 'Your Book Credit is already on your card (Instant Credit).' : 'You’ll earn your Book Credit then.'}<br>${msgLink(x, x.to)} · <a href="${R()}swap-photos/index.html?request=${x.id}">Add a “dropping it off” photo</a></li>`;
}

function requesterItem(x) {
  if (x.status === 'mailed') {
    return `<li>${title(x)}<br>${esc(x.from)} mailed it on ${when(x.mailedAt)}${x.tracking ? ` (tracking ${esc(x.tracking)})` : ''}.${noteFrom(x.from, x.mailNote)}<br>Did it arrive? Telling ${esc(x.from)} earns them their Book Credit.<br>
      ${msgLink(x, x.from)}<br><button type="button" class="btn btn-primary" data-arrived-step="${x.id}" aria-expanded="false" aria-label="It arrived: ${esc(x.title)}">It arrived</button>
      <div class="problem-form" data-arrived-form="${x.id}" hidden>
        <fieldset><legend>How did it arrive?</legend>
          <input type="radio" id="ok-${x.id}" name="how-${x.id}" value="ok" checked> <label for="ok-${x.id}">In good shape</label><br>
          <input type="radio" id="bad-${x.id}" name="how-${x.id}" value="problem"> <label for="bad-${x.id}">With a problem</label>
        </fieldset>
        <div data-problem-form="${x.id}" hidden>
          <fieldset><legend>What went wrong?</legend>
            ${PROBLEMS.map(([k, label], i) => `<input type="radio" id="pr-${x.id}-${k}" name="pr-${x.id}" value="${k}"${i === 0 ? ' checked' : ''}> <label for="pr-${x.id}-${k}">${label}</label><br>`).join('')}
          </fieldset>
          <p><label for="pd-${x.id}">Tell the team a little more (optional)</label><br><textarea id="pd-${x.id}" rows="3" maxlength="2000" style="width:100%"></textarea></p>
          <p class="muted">The team will write back on your Help page. ${esc(x.from)} still earns their credit for mailing it.</p>
        </div>
        <p><label for="ty-${x.id}">Say thank you to ${esc(x.from)} (optional)</label><br><textarea id="ty-${x.id}" rows="2" maxlength="500" style="width:100%" placeholder="Thank you! It came wrapped so nicely."></textarea></p>
        <p><input type="checkbox" id="gj-${x.id}"> <label for="gj-${x.id}">${esc(x.from)} did an extra great job (a lovely copy, carefully wrapped)</label></p>
        <p><button type="button" class="btn btn-primary" data-receive="${x.id}" aria-label="Mark as received: ${esc(x.title)}">Mark as received</button></p>
      </div></li>`;
  }
  return `<li>${title(x)}<br>${x.status === 'requested' ? `Waiting for ${esc(x.from)} to say yes.${x.reachesSenderAt ? ` ${esc(x.from)} will see your request in about an hour (${when(x.reachesSenderAt, true)}), so you can still cancel it until then.` : ''}` : `${esc(x.from)} said yes and will mail it soon.`}${x.senderHome?.length ? ` <span class="muted">(${esc(x.senderHome.join(', '))})</span>` : ''} ${msgLink(x, x.from)}<br>
    ${x.reachesSenderAt ? `<br><button type="button" class="btn btn-plain" data-add-open="${x.id}" aria-expanded="false">Add another book from ${esc(x.from)}</button><div data-add-box="${x.id}" aria-live="polite"></div><br>` : ''}
    ${x.canCancel === false ? `<br><span class="muted">${esc(x.from)} has opened your address, so the request can’t be canceled here. Please send them a message if you need to.</span>` : btn(x.id, 'canceled_by_requester', 'Cancel my request', x.title, 'btn-plain')}</li>`;
}

async function render(m) {
  const r = await api('requests');
  if (!r.ok) return false;
  const { toSend, toMe } = r.data;
  api('postage/free-label').then((f) => {
    const el = $('[data-free-label]');
    if (!el || !f.ok || f.data.kind === 'none') return;
    const per = f.data.kind === 'month' ? 'month' : 'quarter';
    el.textContent = f.data.available
      ? `Your no-fee label for this ${per} is ready. On a book you’ve said you can mail, choose “Printable Postage”: the printing fee is waived. You still pay the postage itself.`
      : `You’ve used your no-fee label for this ${per}. The next one is yours on ${when(f.data.renewsOn)}.`;
    el.hidden = false;
  });
  rows = new Map([...toSend, ...toMe].map((x) => [String(x.id), x]));
  $('[data-name]').textContent = m.member.nickname || m.member.firstName;
  const level = MEMBERSHIPS[m.member.level]?.label || 'Member';
  $('[data-meta]').textContent = [`${level} member`, m.member.joinedOn && `member since ${new Date(m.member.joinedOn + 'T12:00:00').getFullYear()}`, m.member.vacation && 'on Vacation Hold'].filter(Boolean).join(' · ');
  api('stamps').then((st) => {
    if (!st.ok) { $('[data-stamps]').innerHTML = ''; $('[data-card-pp]').innerHTML = ''; $('[data-card-pp-line]').textContent = 'Your Book Passport couldn’t load just now.'; return; }
    const d = st.data;
    $('[data-stamps]').innerHTML = d.stamps.map((x) => `<li class="stamp">${esc(x.name)}</li>`).join('');
    $('[data-card-standing]').innerHTML = `<span class="standing">${esc(d.standing.name)}</span>`;
    const newest = [...d.stamps].sort((a, b) => String(a.on || '').localeCompare(String(b.on || ''))).slice(-4);
    $('[data-card-pp]').innerHTML = newest.map(stampHtml).join('');
    $('[data-card-pp-line]').textContent = d.stamps.length ? `${d.stamps.length} ${d.stamps.length === 1 ? 'Stamp' : 'Stamps'} so far. The newest:` : 'Your first Stamp comes with your first swap. Welcome to the club.';
    const w = d.welcome;
    const wl = $('[data-card-welcome]');
    if (w?.eligible && !w.given) {
      wl.hidden = false;
      wl.textContent = `Your ${w.credits} Welcome Credits are set aside. ${w.steps.filter((x) => !x.done).map((x) => x.text + (x.of ? ` (${x.have} of ${x.of} so far)` : '')).join(', and ')}, and they’re added to your balance.`;
    }
  });
  api('my-map').then((mp) => {
    const box = $('[data-card-map]');
    if (!mp.ok) { box.innerHTML = ''; return; }
    box.innerHTML = memberMapHtml(mp.data, { root: R() });
    wirePinMap(box, mp.data, { root: R() });
  });
  $('[data-note]').textContent = note(toSend, toMe);
  $('[data-live-tosend]').innerHTML = toSend.length ? sendList(toSend) : '<li>Nothing to mail right now.</li>';
  $('[data-live-tome]').innerHTML = toMe.length ? toMe.map(requesterItem).join('') : '<li>Nothing on the way yet.</li>';
  $('[data-live-requests]').hidden = false;
  $('[data-sample-requests]').hidden = true;
  document.querySelectorAll('[data-col]').forEach((th) => (th.style.background = th.dataset.col === m.member.level ? 'var(--accent-soft)' : ''));
  return true;
}

// Thank-you notes other members left me (kept apart from the request notes above: these come after a book arrives).
async function thanks() {
  const list = $('[data-thanks]');
  if (!list) return;
  const r = await api('thanks');
  if (!r.ok) { list.innerHTML = ''; return; }
  const { notes, unread } = r.data;
  list.innerHTML = notes.length ? notes.map((n) => `<li class="thanks-note"><span class="tag-thanks">Thank you</span> from ${esc(n.from)} for <em>${esc(n.title)}</em>, ${when(n.on)}${n.unread ? ' <strong>(new)</strong>' : ''}<br>“${esc(n.body)}”
    <br><button type="button" class="btn-link" data-report-thanks="${n.id}" aria-label="Report this note from ${esc(n.from)}">Report this note</button></li>`).join('')
    : '<li>No notes yet. They’ll show here when a member you mailed a book to writes one.</li>';
  const tag = $('[data-thanks-new]');
  tag.hidden = !unread;
  tag.textContent = unread ? `${unread} new` : '';
  if (unread) api('thanks/read', { method: 'POST', body: {} });
  if (!list.dataset.wired) {
    list.dataset.wired = '1';
    list.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-report-thanks]');
      if (!b || !confirm('Report this note to the PaperBackSwap team? They’ll take a look and may remove it.')) return;
      const out = await api(`thanks/${b.dataset.reportThanks}/report`, { method: 'POST', body: {} });
      $('[data-thanks-msg]').textContent = out.ok ? 'Thank you. The team will take a look.' : say(out);
      if (out.ok) b.remove();
    });
  }
}

function totals(m) {
  if (!m) return;
  $('[data-credits]').textContent = m.glance.credits;
  $('[data-money]').textContent = `$${(m.glance.moneyCents / 100).toFixed(2)}`;
  $('[data-granted]').textContent = m.glance.granted ?? 0;
}

function say2(text) {
  const out = $('[data-live-msg]');
  out.textContent = text;
  out.hidden = !text;
  out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// Arrived from My History ("Mark as received"): go back there afterward.
const BACK_HISTORY = new URLSearchParams(location.search).get('back') === 'history';

me().then(async (m) => {
  if (!m) {
    if (isLive()) {
      $('[data-name]').innerHTML = `<a href="${document.documentElement.dataset.root}sign-in/index.html">Sign in</a> to see your Member Card.`;
      $('[data-sample-requests]').hidden = true;
      $('[data-note]').textContent = 'Your requests, the books you’re mailing and your balances show here once you sign in.';
    }
    return;
  }
  if (!(await render(m))) return;
  onMe(totals);
  thanks();
  wireThanksForm($('[data-live-msg]').parentElement);
  $('[data-live-requests]').addEventListener('change', (e) => {
    const m2 = e.target.name?.match(/^how-(\d+)$/);
    if (m2) document.querySelector(`[data-problem-form="${m2[1]}"]`).hidden = e.target.value !== 'problem';
  });
  $('[data-live-requests]').addEventListener('click', async (e) => {
    const step = e.target.closest('[data-arrived-step]');
    if (step) {
      const form = document.querySelector(`[data-arrived-form="${step.dataset.arrivedStep}"]`);
      form.hidden = !form.hidden;
      step.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) form.querySelector('input')?.focus();
      return;
    }
    const rc = e.target.closest('[data-receive]');
    if (rc) {
      const id = rc.dataset.receive;
      const x = rows.get(id);
      const problem = document.getElementById(`bad-${id}`).checked;
      const body = { to: problem ? 'received_with_problem' : 'received', thanks: document.getElementById(`ty-${id}`).value.trim() || undefined, greatJob: document.getElementById(`gj-${id}`).checked };
      if (problem) {
        body.problem = document.querySelector(`input[name="pr-${id}"]:checked`)?.value || 'other';
        body.details = document.getElementById(`pd-${id}`)?.value || undefined;
      }
      rc.disabled = true;
      const thanks = body.thanks;
      delete body.thanks;
      const r = await api(`requests/${id}`, { method: 'POST', body });
      if (!r.ok) { rc.disabled = false; say2(say(r)); return; }
      // The thank-you note goes through the thank-you notes feature (src/server/feeling.js).
      const t = thanks ? await api(`requests/${id}/thanks`, { method: 'POST', body: { note: thanks } }) : null;
      await render(m);
      if (BACK_HISTORY && !problem && !thanks) {
        const g = await api(`requests/${id}/granted`);
        location.href = `${R()}${g.ok && g.data.wished ? `wish-granted/index.html?request=${id}&back=history` : 'history/index.html'}`;
        return;
      }
      if (!problem && !thanks) {
        const g = await api(`requests/${id}/granted`);
        if (g.ok && g.data.wished) { location.href = `${R()}wish-granted/index.html?request=${id}`; return; }
      }
      if (BACK_HISTORY) $('[data-live-msg]').insertAdjacentHTML('afterend', `<p><a href="${R()}history/index.html">Back to My History</a></p>`);
      say2(DONE[body.to](x) + (t?.ok ? ` Your thank-you note is on its way to ${x.from}.` : t ? ` Your note couldn’t be sent: ${say(t)}` : body.greatJob ? ` We’ll let ${x.from} know they did a great job.` : ''));
      if (!thanks && !problem) $('[data-live-msg]').insertAdjacentHTML('afterend', thanksForm(id, x.from));
      return;
    }
    const ac = e.target.closest('[data-asked-cancel]');
    if (ac) {
      const id = ac.dataset.askedCancel;
      const x = rows.get(id);
      if (!confirm(ASK.asked(x))) return;
      ac.disabled = true;
      const r = await api(`requests/${id}/requester-asked-cancel`, { method: 'POST', body: {} });
      if (!r.ok) { ac.disabled = false; say2(say(r)); return; }
      await render(m);
      say2(DONE.asked({ ...x, printedPostage: r.data.printedPostage }));
      return;
    }
    const ao = e.target.closest('[data-add-open]');
    if (ao) {
      const id = ao.dataset.addOpen;
      const box = document.querySelector(`[data-add-box="${id}"]`);
      if (box.innerHTML) { box.innerHTML = ''; ao.setAttribute('aria-expanded', 'false'); return; }
      const r = await api(`requests/${id}/addable`);
      ao.setAttribute('aria-expanded', 'true');
      if (!r.ok) { box.textContent = say(r); return; }
      box.innerHTML = r.data.open && r.data.copies.length
        ? `<p><label for="add-${id}">Another book from ${esc(rows.get(id).from)}</label><br><select id="add-${id}">${r.data.copies.map((c) => `<option value="${c.id}">${esc(c.title)} by ${esc(c.author)}${c.format === 'audio_cd' ? ' (audio CD, 2 credits)' : ''}</option>`).join('')}</select>
           <button type="button" class="btn btn-primary" data-add-go="${id}">Add it to my request</button></p><p class="muted">They’ll see one request with all your books. It costs the same as asking for each one.</p>`
        : '<p class="muted">They have no other books free right now, or the first hour is over.</p>';
      return;
    }
    const ag = e.target.closest('[data-add-go]');
    if (ag) {
      const id = ag.dataset.addGo;
      ag.disabled = true;
      const r = await api(`requests/${id}/add`, { method: 'POST', body: { copyId: Number(document.getElementById(`add-${id}`).value) } });
      if (!r.ok) { ag.disabled = false; say2(say(r)); return; }
      await render(m);
      say2('Added. They’ll see all your books as one request.');
      return;
    }
    const sa = e.target.closest('[data-show-address]');
    if (sa) {
      if (!confirm('Open the address? Once you do, the requester can no longer cancel this request.')) return;
      sa.disabled = true;
      const r = await api(`requests/${sa.dataset.showAddress}/address`, { method: 'POST', body: {} });
      if (!r.ok) { sa.disabled = false; say2(say(r)); return; }
      await render(m);
      return;
    }
    const b = e.target.closest('[data-move]');
    if (!b) return;
    const { move: id, to } = b.dataset;
    const x = rows.get(id);
    if (ASK[to] && !confirm(ASK[to](x))) return;
    b.disabled = true;
    const body = { to };
    if (to === 'mailed') {
      body.tracking = document.querySelector(`[data-trk="${id}"]`)?.value || undefined;
      body.note = document.querySelector(`[data-mail-note="${id}"]`)?.value.trim() || undefined;
    }
    if (to === 'received_with_problem') {
      body.problem = document.querySelector(`input[name="pr-${id}"]:checked`)?.value || 'other';
      body.details = document.getElementById(`pd-${id}`)?.value || undefined;
    }
    const r = await api(`requests/${id}`, { method: 'POST', body });
    if (!r.ok) { b.disabled = false; say2(say(r)); return; }
    await render(m);
    if (to === 'accepted') {
      say2('');
      const at = document.querySelector(`[data-trk="${id}"]`)?.closest('li');
      at?.insertAdjacentHTML('afterbegin', `<p class="notice" role="status">${esc(DONE.accepted({ ...x, mailBy: rows.get(id)?.mailBy }))}</p>`);
      at?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else if (to === 'received') {
      // A book from their Wish List gets the full Wish Granted moment; any other book, a thank-you form here.
      const g = await api(`requests/${id}/granted`);
      if (g.ok && g.data.wished) { location.href = `${R()}wish-granted/index.html?request=${id}${BACK_HISTORY ? '&back=history' : ''}`; return; }
      if (BACK_HISTORY) { location.href = `${R()}history/index.html`; return; }
      say2(DONE.received(x));
      $('[data-live-msg]').insertAdjacentHTML('afterend', thanksForm(id, x.from));
    } else say2(DONE[to](x));
  });
});
