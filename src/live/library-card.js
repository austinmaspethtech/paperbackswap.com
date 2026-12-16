// My Library Card on the real site: requests to answer and mail, books mailed and on the way.
import { me, api, say, esc, when, onMe, isLive } from '../lib/api.js';
import { MEMBERSHIPS } from '../lib/rules.js';
import { bookwormSvg } from '../lib/bookworm.js';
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
  accepted: (x) => `Thank you. ${x.to}’s address is with the book below. Please mail it by ${when(x.mailBy) || 'the date shown'}.`,
  declined: (x) => `Got it. ${x.to}’s Book Credit has gone back to them, and the next member in line will be offered a copy.`,
  mailed: (x) => `Thank you. ${x.to} has been told it’s on the way. You’ll earn your Book Credit when it arrives.`,
  received: (x) => `Lovely. ${x.from} thanks you, and has earned their Book Credit.`,
  received_with_problem: () => `Thank you for telling us. The team will look into it and write back on your Help page.`,
  canceled_by_requester: () => `Your request is canceled, and your Book Credit is back on your card.`,
  canceled_by_sender: (x) => `Canceled. ${x.to}’s Book Credit has gone back to them.`,
};
const ASK = {
  canceled_by_requester: (x) => `Cancel your request for ${x.title}? Your Book Credit comes back to you.`,
  canceled_by_sender: (x) => `Cancel this swap? ${x.to} gets their Book Credit back, and the book comes off your Bookshelf.`,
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

function senderItem(x) {
  if (x.status === 'requested') {
    return `<li>${title(x)}<br>${esc(x.to)} asked for it on ${when(x.requestedAt)}. Please answer by ${when(x.answerBy)}.${noteFrom(x.to, x.requesterNote)}${wants(x)}<br>
      ${btn(x.id, 'accepted', 'I can mail it', x.title)} ${btn(x.id, 'declined', 'I can’t mail it', x.title, 'btn-plain')}</li>`;
  }
  if (x.status === 'accepted') {
    return `<li>${title(x)}<br>Mail by <strong>${when(x.mailBy)}</strong> to:<address>${x.shipTo ? address(x.shipTo) : esc(x.to) + ' (no address on file yet)'}</address>
${noteFrom(x.to, x.requesterNote)}<br>
      <label for="trk-${x.id}">Tracking number (optional)</label> <input id="trk-${x.id}" data-trk="${x.id}" maxlength="64" /><br>
      <label for="mn-${x.id}">A note for ${esc(x.to)} (optional)</label><br><input id="mn-${x.id}" data-mail-note="${x.id}" maxlength="500" style="width:100%" /><br>
      ${btn(x.id, 'mailed', 'Mailed', x.title)} ${btn(x.id, 'canceled_by_sender', 'I can’t mail it after all', x.title, 'btn-plain')}<br>
      <a href="${R()}wrapper/index.html?request=${x.id}">Print the Wrapper (address sheet)</a> · <a href="${R()}postage/index.html?request=${x.id}">Printable Postage</a> · ${msgLink(x, x.to)}${wants(x)}</li>`;
  }
  return `<li>${title(x)}<br>Mailed ${when(x.mailedAt)}${x.tracking ? ` (tracking ${esc(x.tracking)})` : ''}. Waiting for ${esc(x.to)} to say it arrived. You’ll earn your Book Credit then.<br>${msgLink(x, x.to)}</li>`;
}

function requesterItem(x) {
  if (x.status === 'mailed') {
    return `<li>${title(x)}<br>${esc(x.from)} mailed it on ${when(x.mailedAt)}${x.tracking ? ` (tracking ${esc(x.tracking)})` : ''}.${noteFrom(x.from, x.mailNote)}<br>Did it arrive? One click lets ${esc(x.from)} know, and they earn their Book Credit.<br>
      ${msgLink(x, x.from)}<br>${btn(x.id, 'received', 'Mark as received', x.title)} <button type="button" class="btn btn-plain" data-problem="${x.id}" aria-expanded="false" aria-label="It arrived with a problem: ${esc(x.title)}">It arrived with a problem</button>
      <div class="problem-form" data-problem-form="${x.id}" hidden>
        <fieldset><legend>What went wrong?</legend>
          ${PROBLEMS.map(([k, label], i) => `<input type="radio" id="pr-${x.id}-${k}" name="pr-${x.id}" value="${k}"${i === 0 ? ' checked' : ''}> <label for="pr-${x.id}-${k}">${label}</label><br>`).join('')}
        </fieldset>
        <p><label for="pd-${x.id}">Tell us a little more (optional)</label><br><textarea id="pd-${x.id}" rows="3" maxlength="2000" style="width:100%"></textarea></p>
        <p class="muted">This marks the book received and sends your note to the PaperBackSwap team, who will write back on your Help page.</p>
        <p>${btn(x.id, 'received_with_problem', 'Send to the team', x.title)}</p>
      </div></li>`;
  }
  return `<li>${title(x)}<br>${x.status === 'requested' ? `Waiting for ${esc(x.from)} to say yes.` : `${esc(x.from)} said yes and will mail it soon.`}${x.senderHome?.length ? ` <span class="muted">(${esc(x.senderHome.join(', '))})</span>` : ''} ${msgLink(x, x.from)}<br>
    ${btn(x.id, 'canceled_by_requester', 'Cancel my request', x.title, 'btn-plain')}</li>`;
}

async function render(m) {
  const r = await api('requests');
  if (!r.ok) return false;
  const { toSend, toMe } = r.data;
  rows = new Map([...toSend, ...toMe].map((x) => [String(x.id), x]));
  $('[data-name]').textContent = m.member.nickname || m.member.firstName;
  const level = MEMBERSHIPS[m.member.level]?.label || 'Member';
  $('[data-meta]').textContent = [`${level} member`, m.member.joinedOn && `member since ${new Date(m.member.joinedOn + 'T12:00:00').getFullYear()}`, m.member.vacation && 'on Vacation Hold'].filter(Boolean).join(' · ');
  api('stamps').then((st) => {
    if (!st.ok) { $('[data-stamps]').innerHTML = ''; return; }
    const d = st.data;
    $('[data-stamps]').innerHTML = d.stamps.map((x) => `<li class="stamp">${esc(x.name)}</li>`).join('');
    $('[data-card-worm-pic]').innerHTML = bookwormSvg(d.bookworm.stage, 150);
    $('[data-card-worm-name]').textContent = d.bookworm.name;
    $('[data-card-worm-line]').textContent = `${d.stamps.length} ${d.stamps.length === 1 ? 'Stamp' : 'Stamps'} so far.${d.bookworm.nextName ? ` ${d.bookworm.toGrow} more to grow into a ${d.bookworm.nextName}.` : ''}`;
    const w = d.welcome;
    const wl = $('[data-card-welcome]');
    if (w?.eligible && !w.given) {
      wl.hidden = false;
      wl.textContent = `Your ${w.credits} Welcome Credits are set aside. ${w.steps.filter((x) => !x.done).map((x) => x.text + (x.of ? ` (${x.have} of ${x.of} so far)` : '')).join(', and ')}, and they’re added to your balance.`;
    }
  });
  $('[data-note]').textContent = note(toSend, toMe);
  $('[data-live-tosend]').innerHTML = toSend.length ? toSend.map(senderItem).join('') : '<li>Nothing to mail right now.</li>';
  $('[data-live-tome]').innerHTML = toMe.length ? toMe.map(requesterItem).join('') : '<li>Nothing on the way yet.</li>';
  $('[data-live-requests]').hidden = false;
  $('[data-sample-requests]').hidden = true;
  document.querySelectorAll('[data-col]').forEach((th) => (th.style.background = th.dataset.col === m.member.level ? 'var(--brand-yellow-soft)' : ''));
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

me().then(async (m) => {
  if (!m) {
    if (isLive()) {
      $('[data-name]').innerHTML = `<a href="${document.documentElement.dataset.root}sign-in/index.html">Sign in</a> to see your Library Card.`;
      $('[data-sample-requests]').hidden = true;
      $('[data-note]').textContent = 'Your requests, the books you’re mailing and your balances show here once you sign in.';
    }
    return;
  }
  if (!(await render(m))) return;
  onMe(totals);
  thanks();
  wireThanksForm($('[data-live-msg]').parentElement);
  $('[data-live-requests]').addEventListener('click', async (e) => {
    const p = e.target.closest('[data-problem]');
    if (p) {
      const form = document.querySelector(`[data-problem-form="${p.dataset.problem}"]`);
      form.hidden = !form.hidden;
      p.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) form.querySelector('input')?.focus();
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
      if (g.ok && g.data.wished) { location.href = `${R()}wish-granted/index.html?request=${id}`; return; }
      say2(DONE.received(x));
      $('[data-live-msg]').insertAdjacentHTML('afterend', thanksForm(id, x.from));
    } else say2(DONE[to](x));
  });
});
