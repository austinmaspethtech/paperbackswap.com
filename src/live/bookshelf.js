// My Bookshelf on the live site: post books by ISBN and take them down.
import { me, api, say, esc, when } from '../lib/api.js';
import { isbnMessage } from '../lib/rules.js';
import { sortKey, guideWord } from '../lib/sort-words.js';

const $ = (s) => document.querySelector(s);
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// Tick books to act on several at once (take down); "Select all" ticks every book that isn't in a request.
const picked = new Set();
let openBooks = [];
let pageOpen = [];
function bar() {
  const b = $('[data-shelf-bar]');
  b.hidden = !openBooks.length;
  const n = openBooks.filter((c) => picked.has(c.id)).length;
  const go = $('[data-take-selected]');
  go.disabled = !n;
  delete go.dataset.sure;
  go.textContent = n ? `Take down ${n} selected` : 'Take down selected';
  $('[data-pick-all]').disabled = !pageOpen.length;
  $('[data-pick-all]').textContent = pageOpen.length && pageOpen.every((c) => picked.has(c.id)) ? 'Clear this page' : 'Select all on this page';
  $('[data-pick-count]').textContent = `${n} of ${openBooks.length} selected. Books in a request can’t be taken down here.`;
}

// The shelf is a book: A to Z by title (leading The/A/An ignored), 25 to a page, and each page shows the
// first and last words it covers, like the guide words at the top of a dictionary page.
const PER_PAGE = 25;
let pageNo = 1;
const guide = guideWord;

async function render() {
  const r = await api('bookshelf');
  if (!r.ok) return false;
  r.data.sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)) || a.id - b.id);
  const pages = Math.max(1, Math.ceil(r.data.length / PER_PAGE));
  pageNo = Math.min(pageNo, pages);
  const slice = (n) => r.data.slice((n - 1) * PER_PAGE, n * PER_PAGE);
  const range = (n) => { const x = slice(n); return x.length ? esc(`${guide(x[0].title)}–${guide(x[x.length - 1].title)}`) : ''; };
  const mine = slice(pageNo);
  const nav = $('[data-shelf-pages]');
  if (nav) {
    nav.hidden = pages < 2;
    nav.innerHTML = pages < 2 ? '' : `<p role="status" tabindex="-1" data-shelf-status><strong>Page ${pageNo} of ${pages}</strong> · ${r.data.length} books · this page runs ${range(pageNo)}</p>
      <p>${Array.from({ length: pages }, (_, i) => i + 1).map((n) => n === pageNo ? `<span class="tag" aria-current="page">${n}: ${range(n)}</span>` : `<button type="button" class="btn btn-plain" data-shelf-page="${n}" aria-label="Page ${n}, ${range(n)}">${n}: ${range(n)}</button>`).join(' ')}</p>`;
  }
  const open = r.data.filter((c) => !c.requested);
  for (const id of [...picked]) if (!open.some((c) => c.id === id)) picked.delete(id);
  openBooks = open;
  pageOpen = mine.filter((c) => !c.requested);
  bar();
  $('[data-shelf]').innerHTML = mine.length ? mine.map((c) => `<li>${c.requested ? '' : `<input type="checkbox" data-pick="${c.id}" ${picked.has(c.id) ? 'checked' : ''} aria-label="Select ${esc(c.title)}"> `}<em>${esc(c.title)}</em> <span class="muted">by ${esc(c.author)}, posted ${when(c.postedOn)}${c.note ? `, “${esc(c.note)}”` : ''}</span>
    ${c.requested ? `<span class="tag">Requested</span>` : `${c.wishers ? `<span class="muted"> · ${c.wishers} waiting</span>` : ''}
      <br><button type="button" class="btn btn-plain" data-edit-note="${c.id}" aria-label="Edit note for ${esc(c.title)}">Edit note</button>
      <button type="button" class="btn btn-plain" data-take-down="${c.id}" aria-label="Take down ${esc(c.title)}">Take down</button>
      <form data-note-form="${c.id}" hidden><label for="note-${c.id}">Condition note</label><br /><input id="note-${c.id}" maxlength="300" style="width:100%" value="${esc(c.note || '')}" />
        <button class="btn btn-primary" type="submit">Save note</button></form>`}</li>`).join('')
    : '<li>Your shelf is empty. Post a book above and it’ll show here.</li>';
  return true;
}

me().then(async (m) => {
  if (!m || !(await render())) return;
  $('[data-shelf-pages]')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-shelf-page]');
    if (!b) return;
    pageNo = Number(b.dataset.shelfPage);
    render().then(() => $('[data-shelf-status]')?.focus());
  });
  const form = $('[data-post]');
  const out = $('[data-msg]');
  $('[data-note-row]').hidden = false;
  // Replace the sample handler with the live one.
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    const list = $('#isbns').value.split(/[\s,]+/).filter(Boolean).slice(0, 200);
    if (!list.length) { out.innerHTML = '<p>Type at least one ISBN.</p>'; return; }
    const note = $('#note').value.trim() || undefined;
    const format = $('#format').value;
    const lines = [];
    for (const [i, raw] of list.entries()) {
      if (list.length > 3) out.innerHTML = `<p>Posting ${i + 1} of ${list.length}…</p>`;
      const bad = isbnMessage(raw.replace(/-/g, ''));
      if (bad) { lines.push(`${raw}: ${bad}`); continue; }
      const r = await api('bookshelf', { method: 'POST', body: { isbn: raw, note, format } });
      lines.push(r.ok ? `${r.data.title}: posted.${r.data.offered ? ' Someone on the Wish List has been offered it already.' : r.data.waiting ? ` ${r.data.waiting} members are waiting for it.` : ''}${r.data.homes > 1 ? ` This copy goes on to its ${ordinal(r.data.homes + 1)} home.` : ''}` : `${raw}: ${say(r)}`);
    }
    out.innerHTML = lines.map((x) => `<p>${esc(x)}</p>`).join('');
    $('#isbns').value = '';
    render();
  }, true);
  // Edit a condition note in place.
  $('[data-shelf]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-note]');
    if (!b) return;
    const f = $(`[data-note-form="${b.dataset.editNote}"]`);
    f.hidden = !f.hidden;
    if (!f.hidden) f.querySelector('input').focus();
  });
  $('[data-shelf]').addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-note-form]');
    if (!f) return;
    e.preventDefault();
    const r = await api(`bookshelf/${f.dataset.noteForm}/note`, { method: 'POST', body: { note: f.querySelector('input').value } });
    out.innerHTML = `<p>${esc(r.ok ? 'Condition note saved.' : say(r))}</p>`;
    if (r.ok) render();
  });
  // Books with no ISBN.
  const ni = $('[data-no-isbn-form]');
  ni?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('[data-no-isbn-msg]');
    const r = await api('bookshelf/no-isbn', { method: 'POST', body: { title: $('#ni-title').value, author: $('#ni-author').value, format: $('#ni-format').value, note: $('#ni-note').value.trim() || undefined } });
    msg.textContent = r.ok ? `${r.data.title}: posted with club number ${r.data.clubNumber}.${r.data.offered ? ' Someone on the Wish List has been offered it already.' : ''}` : say(r);
    if (r.ok) { ni.reset(); render(); }
  });
  // Pause just the shelf.
  const holdPanel = $('[data-shelf-hold-panel]');
  if (holdPanel) {
    let held = false;
    const showHold = () => {
      $('[data-shelf-hold-status]').textContent = held ? 'Your shelf is paused. Members can see your books but can’t request them.' : 'Your shelf is open for requests.';
      $('[data-shelf-hold]').textContent = held ? 'Open my shelf again' : 'Pause my shelf';
    };
    const a = await api('account');
    if (a.ok) {
      held = !!a.data.shelfHold;
      holdPanel.hidden = false;
      showHold();
      $('[data-shelf-hold]').addEventListener('click', async () => {
        const r = await api('account/shelf-hold', { method: 'POST', body: { on: !held } });
        if (!r.ok) { $('[data-shelf-hold-status]').textContent = say(r); return; }
        held = r.data.shelfHold;
        showHold();
        if (!held && r.data.offered) $('[data-shelf-hold-status]').textContent += ` ${r.data.offered} of your books ${r.data.offered === 1 ? 'has' : 'have'} been offered to members who were waiting.`;
      });
    }
  }
  // Instant Credit switch and what the member's record looks like.
  const instantPanel = $('[data-instant-panel]');
  if (instantPanel) {
    const a = await api('account');
    if (a.ok && a.data.instantCredit) {
      let { on } = a.data.instantCredit;
      const rec = a.data.instantCredit;
      const showInstant = () => {
        const earned = rec.goodRecord ? 'Your sending record is good, so it applies to you.' : `You’re not there yet: ${rec.sends} sent so far${rec.sends ? `, ${rec.good} arrived with no trouble` : ''}. It starts once you have ${rec.minSends} sent and 95 out of 100 arrive well.`;
        $('[data-instant-status]').textContent = `Instant Credit is ${on ? 'on' : 'off'}. ${earned}`;
        $('[data-instant-toggle]').textContent = on ? 'Turn Instant Credit off' : 'Turn Instant Credit on';
      };
      instantPanel.hidden = false;
      showInstant();
      $('[data-instant-toggle]').addEventListener('click', async () => {
        const r = await api('account/instant-credit', { method: 'POST', body: { on: !on } });
        if (!r.ok) { $('[data-instant-status]').textContent = say(r); return; }
        on = r.data.instantCredit; showInstant();
      });
    }
  }
  $('[data-shelf]').addEventListener('change', (e) => {
    const c = e.target.closest('[data-pick]');
    if (!c) return;
    c.checked ? picked.add(Number(c.dataset.pick)) : picked.delete(Number(c.dataset.pick));
    bar();
  });
  $('[data-shelf-bar]').addEventListener('click', async (e) => {
    const all = e.target.closest('[data-pick-all]');
    const go = e.target.closest('[data-take-selected]');
    if (all) {
      if (pageOpen.every((c) => picked.has(c.id))) pageOpen.forEach((c) => picked.delete(c.id)); else pageOpen.forEach((c) => picked.add(c.id));
      document.querySelectorAll('[data-pick]').forEach((c) => { c.checked = picked.has(Number(c.dataset.pick)); });
      bar();
    } else if (go && !go.disabled) {
      if (!go.dataset.sure) {
        go.dataset.sure = '1';
        go.textContent = `Yes, take down ${picked.size}`;
        out.innerHTML = `<p>Take down ${picked.size} book${picked.size === 1 ? '' : 's'}? Press the button again to confirm. Change your ticks to cancel.</p>`;
        return;
      }
      go.disabled = true;
      let done = 0, failed = 0;
      for (const id of [...picked]) { const r = await api(`bookshelf/${id}/remove`, { method: 'POST' }); if (r.ok) { done++; picked.delete(id); } else failed++; }
      out.innerHTML = `<p>Took down ${done} book${done === 1 ? '' : 's'}.${failed ? ` ${failed} couldn’t be taken down (it may have a request now).` : ''}</p>`;
      await render();
      const again = $('[data-pick-all]');
      if (!$('[data-shelf-bar]').hidden) again.focus(); else { const h2 = $('[data-shelf]').closest('section').querySelector('h2'); h2.tabIndex = -1; h2.focus(); }
    }
  });
  $('[data-shelf]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-take-down]');
    if (!b) return;
    b.disabled = true;
    const r = await api(`bookshelf/${b.dataset.takeDown}/remove`, { method: 'POST' });
    out.innerHTML = `<p>${esc(r.ok ? 'Taken down.' : say(r))}</p>`;
    render();
  });
});

// Arriving from "Grant a Special Wish" (Find): the book's ISBN is ready to post.
{
  const isbn = new URLSearchParams(location.search).get('isbn');
  const box = document.getElementById('isbns');
  if (box && isbn && /^[0-9Xx-]{10,17}$/.test(isbn) && !box.value) { box.value = isbn; box.focus(); }
}
