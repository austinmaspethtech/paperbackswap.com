// Discussion Forums on the live site. Anyone can read; Standard and Limited members can post.
// Views: the list of forums, one forum's topics (?forum=slug), or one topic (?topic=id).
import { me, api, say, esc, when } from '../lib/api.js';
import { smilies, reactionBar, wireReactions, smiliePicker, wireSmilies, photoField, uploadPhotos, photoStrip } from './fun.js';
const thanksLine = (n) => (n ? `${n} ${n === 1 ? 'member says' : 'members say'} thank you` : '');

const $ = (s) => document.querySelector(s);
const box = () => $('[data-live-forums]');
const here = (q) => `?${new URLSearchParams(q)}`;
// A post's text, with quoted lines ("> ...") shown as a quote block. Everything is escaped first.
function body(text) {
  const out = [];
  let quote = [];
  const flush = () => { if (quote.length) { out.push(`<blockquote class="quote">${quote.map(esc).join('<br>')}</blockquote>`); quote = []; } };
  for (const line of String(text).split('\n')) {
    if (/^>\s?/.test(line)) quote.push(line.replace(/^>\s?/, ''));
    else { flush(); out.push(`<span>${smilies(esc(line))}</span><br>`); }
  }
  flush();
  return out.join('');
}

async function show() {
  const p = new URLSearchParams(location.search);
  const member = await me();
  const nav = `<p><a href="${here({})}">All forums</a></p>`;
  let html = '';
  if (p.get('topic')) {
    const r = await api(`topics/${encodeURIComponent(p.get('topic'))}`);
    if (r.offline) return false;
    if (!r.ok) { html = `<p>${esc(say(r))}</p>`; }
    else {
      const t = r.data;
      html = `<p><a href="${here({ forum: t.forum.slug })}">${esc(t.forum.name)}</a></p><h2>${esc(t.title)}</h2>
        ${t.canModerate ? `<p class="muted">You can look after this topic: <button type="button" class="btn btn-plain" data-mod="topic" data-mod-id="${t.id}">Hide this whole topic</button></p>` : ''}
        ${member ? `<p><button type="button" class="btn btn-plain" data-watch="${t.id}" aria-pressed="${!!t.watching}">${t.watching ? '✓ Watching this topic' : 'Watch this topic'}</button> <span class="muted">We’ll email you when someone replies.</span></p>` : ''}
        <ol class="posts">${t.posts.map((x) => `<li class="panel" data-post="${x.id}"><p class="muted"><strong><a href="${document.documentElement.dataset.root}member/index.html?n=${encodeURIComponent(x.by)}" class="who">${esc(x.by)}</a></strong>${(x.labels || []).map((l) => ` <span class="tag">${esc(l)}</span>`).join('')} · ${when(x.at, true)}${x.edited ? ` · edited ${when(x.edited, true)}` : ''} · post #${x.id}</p>
          <div data-post-body data-raw="${esc(x.body)}">${body(x.body)}</div>${photoStrip(x.photos)}${reactionBar('post', x.id, x.reactions, !!member, x.mine)}${x.signature ? `<p class="muted" style="border-top:1px solid var(--border);padding-top:4px">${esc(x.signature)}</p>` : ''}
          ${member ? `<p>${t.locked ? '' : `<button type="button" class="btn btn-plain" data-quote="${x.id}" aria-label="Quote ${esc(x.by)}’s post #${x.id}">Quote</button> `}${x.mine
            ? `<button type="button" class="btn btn-plain" data-edit="${x.id}" aria-label="Edit your post #${x.id}">Edit</button> <button type="button" class="btn btn-plain" data-remove-post="${x.id}" aria-label="Remove your post #${x.id}">Remove</button>`
            : `<button type="button" class="btn btn-plain mark-btn" data-thank="${x.id}" aria-pressed="${!!x.thanked}" aria-label="Thank ${esc(x.by)} for post #${x.id}">${x.thanked ? '✓ Thanked' : 'Thank you'}</button>`}
            <span class="muted" data-thanks-n="${x.id}">${thanksLine(x.thanks)}</span>${t.canModerate && !x.mine ? ` <button type="button" class="btn btn-plain" data-mod="post" data-mod-id="${x.id}" aria-label="Hide post #${x.id}">Hide post</button>` : ''}</p>` : (x.thanks ? `<p class="muted">${thanksLine(x.thanks)}</p>` : '')}</li>`).join('')}</ol>
        ${t.locked ? '<p>This topic is closed to new replies.</p>' : member ? `<form data-reply-live><p><label for="rbody">Your reply</label><br><textarea id="rbody" rows="4" style="width:100%" maxlength="5000" required></textarea></p>${smiliePicker('rbody')}${photoField('rphotos')}<p><button class="btn btn-primary">Post reply</button></p></form>` : signInLine()}`;
    }
  } else if (p.get('forum')) {
    const r = await api(`forums/${encodeURIComponent(p.get('forum'))}`);
    if (r.offline) return false;
    if (!r.ok) { html = nav + `<p>${esc(say(r))}</p>`; }
    else {
      const { forum, topics } = r.data;
      html = nav + `<h2>${esc(forum.name)}</h2>
        <table><thead><tr><th scope="col">Topic</th><th scope="col">Started by</th><th scope="col">Replies</th><th scope="col">Last post</th></tr></thead>
        <tbody>${topics.map((t) => `<tr><td><a href="${here({ topic: t.id })}">${esc(t.title)}</a></td><td>${esc(t.by)}</td><td>${t.replies}</td><td>${when(t.lastPost, true)}</td></tr>`).join('') || '<tr><td colspan="4">No posts here yet. Be the first to start one!</td></tr>'}</tbody></table>
        ${member ? `<form data-new-topic id="start-post" style="margin-top:16px"><h3>Start a new post</h3>
          <p><label for="ttitle">Topic title</label><br><input id="ttitle" maxlength="120" required style="width:100%"></p>
          <p><label for="tbody">Your post</label><br><textarea id="tbody" rows="4" maxlength="5000" required style="width:100%"></textarea></p>
          ${smiliePicker('tbody')}${photoField('tphotos')}
          <p><button class="btn btn-primary">Post topic</button></p></form>` : signInLine()}`;
    }
  } else {
    const r = await api('forums');
    if (r.offline || !r.ok) return false;
    const q = p.get('search');
    let found = '';
    if (q) {
      const sr = await api(`forum-search?q=${encodeURIComponent(q)}`);
      found = `<h2>Topics mentioning “${esc(q)}”</h2><ul class="req-list">${(sr.ok ? sr.data : []).map((x) => `<li><a href="${here({ topic: x.topicId })}">${esc(x.title)}</a> <span class="muted">in ${esc(x.forum)} · ${esc(x.by)} · ${when(x.at, true)}</span><br>${esc(x.snippet)}${x.snippet.length >= 200 ? '…' : ''}</li>`).join('') || '<li>Nothing found. Try fewer words.</li>'}</ul>`;
    }
    html = `<form data-forum-search role="search" style="display:flex;gap:8px;flex-wrap:wrap"><label for="fq" class="skip">Search the forums</label><input id="fq" type="search" value="${esc(q || '')}" placeholder="Search the forums" style="flex:1;min-width:200px"><button class="btn btn-primary">Search</button></form>${found}
      <table><thead><tr><th scope="col">Forum</th><th scope="col">Topics</th><th scope="col">Last post</th></tr></thead>
      <tbody>${r.data.map((f) => `<tr><td><a href="${here({ forum: f.slug })}"><strong>${esc(f.name)}</strong></a><br><span class="muted">${esc(f.blurb)}</span></td><td>${f.topics}</td><td>${f.lastPost ? when(f.lastPost, true) : '–'}</td></tr>`).join('')}</tbody></table>`;
  }
  box().querySelector('[data-forum-body]').innerHTML = html + '<p data-forum-msg aria-live="polite" role="status"></p>';
  box().hidden = false;
  $('[data-sample-forums]').hidden = true;
  return true;
}

function signInLine() {
  return `<p><a href="${document.documentElement.dataset.root}sign-in/index.html">Sign in</a> to join the conversation.</p>`;
}

show().then((ok) => {
  if (!ok) return;
  try { const n = sessionStorage.getItem('pbs-mod-note'); if (n) { sessionStorage.removeItem('pbs-mod-note'); const m = $('[data-forum-msg]'); if (m) m.textContent = n; } } catch {}
  box().addEventListener('keydown', (e) => {
    const r = e.target.closest?.('[data-mod-reason]');
    if (r && e.key === 'Enter') { e.preventDefault(); box().querySelector(`[data-mod-go="${r.dataset.modReason}"]`)?.click(); }
  });
  wireReactions(box(), (t) => { const m = $('[data-forum-msg]'); if (m) m.textContent = t; });
  wireSmilies(box());
  box().addEventListener('click', async (e) => {
    const msg = $('[data-forum-msg]');
    const quote = e.target.closest('[data-quote]');
    const edit = e.target.closest('[data-edit]');
    const rm = e.target.closest('[data-remove-post]');
    const save = e.target.closest('[data-save-edit]');
    const thank = e.target.closest('[data-thank]');
    const watch = e.target.closest('[data-watch]');
    const mod = e.target.closest('[data-mod]');
    const modGo = e.target.closest('[data-mod-go]');
    if (mod) {
      // Hide from the post itself (staff anywhere, Game Moderators in Games). A reason goes in the staff log.
      const key = `${mod.dataset.mod}-${mod.dataset.modId}`;
      if (!box().querySelector(`[data-mod-form="${key}"]`)) {
        mod.insertAdjacentHTML('afterend', `<span data-mod-form="${key}"> <label for="mr-${key}">Reason</label> <input id="mr-${key}" data-mod-reason="${key}" maxlength="500" style="width:14em"> <button type="button" class="btn btn-primary" data-mod-go="${key}">Hide</button> <span role="status" aria-live="polite" data-mod-msg="${key}"></span></span>`);
      }
      $(`#mr-${key}`).focus();
      return;
    }
    if (modGo) {
      const [kind, id] = modGo.dataset.modGo.split('-');
      const note = $(`#mr-${modGo.dataset.modGo}`).value.trim();
      const near = box().querySelector(`[data-mod-msg="${modGo.dataset.modGo}"]`);
      if (note.length < 3) { near.textContent = 'Please add a short reason. It goes in the staff log.'; return; }
      const r = await api(`${kind === 'topic' ? 'topics' : 'posts'}/${id}/moderate`, { method: 'POST', body: { hidden: true, note } });
      if (!r.ok) { near.textContent = say(r); return; }
      if (kind === 'topic') { try { sessionStorage.setItem('pbs-mod-note', 'The topic is hidden. Staff can show it again from the Staff Desk.'); } catch {} location.href = here({}); return; }
      const gone = box().querySelector(`[data-post="${id}"]`);
      const line = document.createElement('p');
      line.setAttribute('role', 'status'); line.className = 'muted'; line.tabIndex = -1;
      line.textContent = `Post #${id} is hidden. Staff can show it again from the Staff Desk.`;
      if (gone) { gone.replaceWith(line); line.focus(); } else if (msg) msg.textContent = line.textContent;
      return;
    }
    if (watch) {
      const on = watch.getAttribute('aria-pressed') !== 'true';
      const r = await api(`topics/${watch.dataset.watch}/watch`, { method: 'POST', body: { on } });
      if (!r.ok) { if (msg) msg.textContent = say(r); return; }
      watch.setAttribute('aria-pressed', String(on));
      watch.textContent = on ? '✓ Watching this topic' : 'Watch this topic';
      return;
    }
    if (thank) {
      const on = thank.getAttribute('aria-pressed') !== 'true';
      const r = await api(`posts/${thank.dataset.thank}/thanks`, { method: 'POST', body: { on } });
      if (!r.ok) { if (msg) msg.textContent = say(r); return; }
      thank.setAttribute('aria-pressed', String(on));
      thank.textContent = on ? '✓ Thanked' : 'Thank you';
      const n = box().querySelector(`[data-thanks-n="${thank.dataset.thank}"]`);
      if (n) n.textContent = thanksLine(r.data.thanks);
      return;
    }
    if (quote) {
      const li = quote.closest('[data-post]');
      const who = li.querySelector('strong').textContent;
      const text = li.querySelector('[data-post-body]').dataset.raw.split('\n').slice(0, 6).map((l) => `> ${l}`).join('\n');
      const area = $('#rbody');
      if (area) { area.value = `${who} wrote:\n${text}\n\n${area.value}`; area.focus(); }
    }
    if (edit) {
      const li = edit.closest('[data-post]');
      const body = li.querySelector('[data-post-body]');
      body.outerHTML = `<p><label for="e-${edit.dataset.edit}">Edit your post</label><br><textarea id="e-${edit.dataset.edit}" rows="4" maxlength="5000" style="width:100%">${esc(body.dataset.raw)}</textarea><br><button type="button" class="btn btn-primary" data-save-edit="${edit.dataset.edit}">Save</button></p>`;
      edit.hidden = true;
    }
    if (save) {
      const r = await api(`posts/${save.dataset.saveEdit}/edit`, { method: 'POST', body: { body: $(`#e-${save.dataset.saveEdit}`).value } });
      if (r.ok) { await show(); return; }
      msg.textContent = say(r);
    }
    if (rm && confirm('Remove your post? It can’t be put back.')) {
      const r = await api(`posts/${rm.dataset.removePost}/remove`, { method: 'POST' });
      if (r.ok) { await show(); return; }
      msg.textContent = say(r);
    }
  });
  box().addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = new URLSearchParams(location.search);
    const msg = $('[data-forum-msg]');
    if (e.target.matches('[data-forum-search]')) { location.search = here({ search: $('#fq').value.trim() }); return; }
    let r;
    if (e.target.matches('[data-new-topic]')) {
      r = await api(`forums/${p.get('forum')}`, { method: 'POST', body: { title: $('#ttitle').value, body: $('#tbody').value } });
      if (r.ok) { await uploadPhotos(r.data.postId, 'tphotos'); location.search = here({ topic: r.data.topicId }); return; }
    } else if (e.target.matches('[data-reply-live]')) {
      r = await api(`topics/${p.get('topic')}`, { method: 'POST', body: { body: $('#rbody').value } });
      if (r.ok) { const note = await uploadPhotos(r.data.postId, 'rphotos'); await show(); if (note) $('[data-forum-msg]').textContent = note; return; }
    }
    if (r && !r.ok) msg.textContent = say(r);
  });
});

// My Friends and Topics I'm watching (C26), for signed-in members on the forums home.
(async () => {
  const panel = $('[data-my-community]');
  if (!panel || new URLSearchParams(location.search).toString()) return;
  const m = await me();
  if (!m) return;
  const R = document.documentElement.dataset.root;
  const [f, w] = await Promise.all([api('friends'), api('watched-topics')]);
  if (!f.ok) return;
  panel.hidden = false;
  const page = (n) => `${R}member/index.html?n=${encodeURIComponent(n)}`;
  $('[data-friends]').innerHTML = f.data.map((x) => `<li><a href="${page(x.nickname)}"><strong>${esc(x.nickname)}</strong></a> <span class="muted">member since ${x.since}${x.onShelf != null ? ` · ${x.onShelf} ${x.onShelf === 1 ? 'book' : 'books'} on their shelf` : ''}</span>
    ${x.justPosted.length ? `<br>Just posted: ${x.justPosted.map((b) => `<a href="${R}book/index.html?isbn=${b.isbn}"><em>${esc(b.title)}</em></a>`).join(', ')}` : ''}</li>`).join('')
    || '<li>No friends added yet. Open a member’s page from the forums and choose “Add to my Friends”.</li>';
  $('[data-watched]').innerHTML = (w.ok ? w.data : []).map((t) => `<li><a href="${here({ topic: t.topicId })}">${esc(t.title)}</a> <span class="muted">in ${esc(t.forum)} · ${when(t.lastPost, true)}</span>${t.unread ? ' <span class="tag">New replies</span>' : ''}</li>`).join('')
    || '<li>You aren’t watching any topics. Topics you start are watched for you, and you can watch any topic from its page.</li>';
})();
