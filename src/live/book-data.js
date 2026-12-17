// Volunteer Desk (C28): Book Data volunteers and staff fix books and merge duplicates.
// Server side: src/server/staff-tools.js (findBooks, editWork, editEdition, mergeWorks).
import { me, api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { const m = $('[data-msg]'); m.textContent = t; m.hidden = !t; };
const ROLE = { tour_guide: 'Tour Guide', book_data: 'Book Data volunteer', game_moderator: 'Game Moderator' };
const FORMAT = { paperback: 'Paperback', hardcover: 'Hardcover', audio_cd: 'Audio book', other: 'Other' };
let lastQ = '';

function bookForm(b) {
  const f = (k) => `bk-${b.id}-${k}`;
  return `<form class="panel" data-book="${b.id}">
    <h3>Book ${b.id}: ${esc(b.title)}</h3>
    ${b.editions[0]?.isbn ? `<p><a href="${document.documentElement.dataset.root}book/index.html?isbn=${encodeURIComponent(b.editions[0].isbn)}" target="_blank" rel="noopener">Open the book’s page</a> (new tab)</p>` : ''}
    <p class="muted">${b.editions.length} edition${b.editions.length === 1 ? '' : 's'} · ${b.wishes} wish${b.wishes === 1 ? '' : 'es'} · ${b.reviews} review${b.reviews === 1 ? '' : 's'}</p>
    <p style="display:flex;gap:12px;flex-wrap:wrap">
      <span><label for="${f('title')}">Title</label><br><input id="${f('title')}" data-k="title" value="${esc(b.title)}" maxlength="300" style="width:18em"></span>
      <span><label for="${f('author')}">Author</label><br><input id="${f('author')}" data-k="author" value="${esc(b.author)}" maxlength="300" style="width:14em"></span>
      <span><label for="${f('genre')}">Genre</label><br><input id="${f('genre')}" data-k="genre" value="${esc(b.genre || '')}" maxlength="60" style="width:10em"></span>
      <span><label for="${f('series')}">Series</label><br><input id="${f('series')}" data-k="series" value="${esc(b.series || '')}" maxlength="200" style="width:12em"></span>
      <span><label for="${f('no')}">No. in series</label><br><input id="${f('no')}" data-k="seriesNo" value="${b.seriesNo ?? ''}" inputmode="numeric" style="width:5em"></span>
    </p>
    <p><label for="${f('note')}">Reason (goes in the staff log)</label><br><input id="${f('note')}" data-note maxlength="500" style="width:100%" placeholder="For example: title had a typo"></p>
    <p><button class="btn btn-primary">Save book</button></p>
    <h4>Editions</h4>
    <ul class="req-list">${b.editions.map((e) => `<li>
      <strong>${esc(e.isbn)}</strong> · ${e.copies} on shelves
      <p style="display:flex;gap:12px;flex-wrap:wrap;align-items:end">
        <span><label for="ed-${e.isbn}-fmt">Format</label><br><select id="ed-${e.isbn}-fmt">${Object.entries(FORMAT).map(([k, v]) => `<option value="${k}"${k === e.format ? ' selected' : ''}>${v}</option>`).join('')}</select></span>
        <span><label for="ed-${e.isbn}-move">Belongs to book number</label><br><input id="ed-${e.isbn}-move" inputmode="numeric" value="${b.id}" style="width:7em"></span>
      </p>
      <p><label for="ed-${e.isbn}-desc">Description${e.staffDescription ? ' (written by the club)' : ''}</label><br><textarea id="ed-${e.isbn}-desc" rows="3" maxlength="4000" style="width:100%">${esc(e.description || '')}</textarea></p>
      <p><label for="ed-${e.isbn}-note">Reason</label> <input id="ed-${e.isbn}-note" maxlength="500" style="width:60%"> <button type="button" class="btn btn-plain" data-edition="${e.isbn}" data-book-id="${b.id}">Save edition</button></p>
    </li>`).join('')}</ul>
  </form>`;
}

async function find(q) {
  lastQ = q;
  const r = await api(`volunteer/books?q=${encodeURIComponent(q)}`);
  if (!r.ok) { tell(say(r)); return; }
  $('[data-books]').innerHTML = r.data.map(bookForm).join('') || '<p>No book found. Try an ISBN or fewer words.</p>';
}

me().then(async (m) => {
  if (!m) { $('[data-gate]').innerHTML = `Please <a href="${document.documentElement.dataset.root}sign-in/index.html">sign in</a> to use the Volunteer Desk.`; return; }
  const r = await api('volunteer/me');
  if (!r.ok) { $('[data-gate]').textContent = r.offline ? 'The Volunteer Desk works on the live test site.' : say(r); return; }
  if (!r.data.staff && !r.data.roles.includes('book_data')) {
    $('[data-gate]').textContent = r.data.roles.length
      ? `You’re a ${r.data.roles.map((x) => ROLE[x]).join(' and ')}. Book data needs the Book Data role; staff can add it.`
      : 'This page is for club volunteers. If you’d like to help fix book data, ask the team on the Help page.';
    return;
  }
  $('[data-gate]').hidden = true;
  $('[data-desk]').hidden = false;
  $('[data-roles]').textContent = r.data.staff ? 'You’re signed in as staff.' : `Your roles: ${r.data.roles.map((x) => ROLE[x]).join(', ')}.`;
  const q = new URLSearchParams(location.search).get('q');
  if (q) { $('#bd-q').value = q; await find(q); }
});

$('[data-find]').addEventListener('submit', (e) => { e.preventDefault(); find($('#bd-q').value.trim()); });

$('[data-books]').addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-book]');
  if (!form) return;
  e.preventDefault();
  const body = { note: form.querySelector('[data-note]').value };
  for (const i of form.querySelectorAll('[data-k]')) body[i.dataset.k] = i.value;
  const r = await api(`volunteer/books/${form.dataset.book}`, { method: 'POST', body });
  tell(r.ok ? (r.data.changed.length ? `Saved: ${r.data.changed.join(', ').replace('series_no', 'number in series')}.` : 'Nothing changed.') : say(r));
  if (r.ok && r.data.changed.length) await find(lastQ);
});

$('[data-books]').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-edition]');
  if (!b) return;
  const isbn = b.dataset.edition;
  const move = Number($(`#ed-${isbn}-move`).value);
  const body = { format: $(`#ed-${isbn}-fmt`).value, description: $(`#ed-${isbn}-desc`).value, note: $(`#ed-${isbn}-note`).value };
  if (move && move !== Number(b.dataset.bookId)) body.moveToWorkId = move;
  const r = await api(`volunteer/editions/${isbn}`, { method: 'POST', body });
  tell(r.ok ? (r.data.changed.length ? `Edition saved: ${r.data.changed.join(', ')}.` : 'Nothing changed.') : say(r));
  if (r.ok) await find(lastQ);
});

$('[data-merge]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const keepId = Number($('#mg-keep').value), mergeId = Number($('#mg-gone').value);
  const box = $('[data-merge-confirm]');
  if (box.hidden || box.dataset.pair !== `${keepId}:${mergeId}`) {
    if (keepId === mergeId) { box.hidden = true; tell('Those are the same book. Please enter two different book numbers.'); return; }
    const [k, g] = await Promise.all([api(`volunteer/books?q=${keepId}`), api(`volunteer/books?q=${mergeId}`)]);
    const kb = k.ok && k.data[0], gb = g.ok && g.data[0];
    if (!kb || !gb) { box.hidden = true; tell('Please check both book numbers: one wasn’t found.'); return; }
    tell('');
    box.innerHTML = `<p>Keep <strong>${esc(kb.title)}</strong> by ${esc(kb.author)} (book ${kb.id}) and merge in <strong>${esc(gb.title)}</strong> by ${esc(gb.author)} (book ${gb.id}, ${gb.editions.length} edition${gb.editions.length === 1 ? '' : 's'}, ${gb.wishes} wish${gb.wishes === 1 ? '' : 'es'})? Press Merge again to confirm.</p>`;
    box.dataset.pair = `${keepId}:${mergeId}`;
    box.hidden = false;
    return;
  }
  const r = await api('volunteer/merge', { method: 'POST', body: { keepId, mergeId, note: $('#mg-note').value } });
  box.hidden = true;
  tell(r.ok ? `Merged book ${mergeId} into book ${keepId}.` : say(r));
  if (r.ok) { e.target.reset(); await find(String(keepId)); }
});
