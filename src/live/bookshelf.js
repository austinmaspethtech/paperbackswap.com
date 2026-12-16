// My Bookshelf on the live site: post books by ISBN and take them down.
import { me, api, say, esc, when } from '../lib/api.js';
import { isbnMessage } from '../lib/rules.js';

const $ = (s) => document.querySelector(s);
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

async function render() {
  const r = await api('bookshelf');
  if (!r.ok) return false;
  $('[data-shelf]').innerHTML = r.data.length ? r.data.map((c) => `<li><em>${esc(c.title)}</em> <span class="muted">by ${esc(c.author)}, posted ${when(c.postedOn)}${c.note ? `, “${esc(c.note)}”` : ''}</span>
    ${c.requested ? `<span class="tag">Requested</span>` : `${c.wishers ? `<span class="muted"> · ${c.wishers} waiting</span>` : ''} <button type="button" class="btn btn-plain" data-take-down="${c.id}" aria-label="Take down ${esc(c.title)}">Take down</button>`}</li>`).join('')
    : '<li>Your shelf is empty. Post a book above and it’ll show here.</li>';
  return true;
}

me().then(async (m) => {
  if (!m || !(await render())) return;
  const form = $('[data-post]');
  const out = $('[data-msg]');
  $('[data-note-row]').hidden = false;
  // Replace the sample handler with the live one.
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    const list = $('#isbns').value.split(/[\s,]+/).filter(Boolean).slice(0, 20);
    if (!list.length) { out.innerHTML = '<p>Type at least one ISBN.</p>'; return; }
    const note = $('#note').value.trim() || undefined;
    const format = $('#format').value;
    const lines = [];
    for (const raw of list) {
      const bad = isbnMessage(raw.replace(/-/g, ''));
      if (bad) { lines.push(`${raw}: ${bad}`); continue; }
      const r = await api('bookshelf', { method: 'POST', body: { isbn: raw, note, format } });
      lines.push(r.ok ? `${r.data.title}: posted.${r.data.offered ? ' Someone on the Wish List has been offered it already.' : r.data.waiting ? ` ${r.data.waiting} members are waiting for it.` : ''}${r.data.homes > 1 ? ` This copy goes on to its ${ordinal(r.data.homes + 1)} home.` : ''}` : `${raw}: ${say(r)}`);
    }
    out.innerHTML = lines.map((x) => `<p>${esc(x)}</p>`).join('');
    $('#isbns').value = '';
    render();
  }, true);
  $('[data-shelf]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-take-down]');
    if (!b) return;
    b.disabled = true;
    const r = await api(`bookshelf/${b.dataset.takeDown}/remove`, { method: 'POST' });
    out.innerHTML = `<p>${esc(r.ok ? 'Taken down.' : say(r))}</p>`;
    render();
  });
});
