// Discussion Forums on the live site. Anyone can read; Standard and Limited members can post.
// Views: the list of forums, one forum's topics (?forum=slug), or one topic (?topic=id).
import { me, api, say, esc, when } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const box = () => $('[data-live-forums]');
const here = (q) => `?${new URLSearchParams(q)}`;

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
        <ol class="posts">${t.posts.map((x) => `<li class="panel"><p class="muted"><strong>${esc(x.by)}</strong> · ${when(x.at, true)} · post #${x.id}</p><p style="white-space:pre-line">${esc(x.body)}</p></li>`).join('')}</ol>
        ${t.locked ? '<p>This topic is closed to new replies.</p>' : member ? `<form data-reply-live><p><label for="rbody">Your reply</label><br><textarea id="rbody" rows="4" style="width:100%" maxlength="5000" required></textarea></p><p><button class="btn btn-primary">Post reply</button></p></form>` : signInLine()}`;
    }
  } else if (p.get('forum')) {
    const r = await api(`forums/${encodeURIComponent(p.get('forum'))}`);
    if (r.offline) return false;
    if (!r.ok) { html = nav + `<p>${esc(say(r))}</p>`; }
    else {
      const { forum, topics } = r.data;
      html = nav + `<h2>${esc(forum.name)}</h2>
        <table><thead><tr><th scope="col">Topic</th><th scope="col">Started by</th><th scope="col">Replies</th><th scope="col">Last post</th></tr></thead>
        <tbody>${topics.map((t) => `<tr><td><a href="${here({ topic: t.id })}">${esc(t.title)}</a></td><td>${esc(t.by)}</td><td>${t.replies}</td><td>${when(t.lastPost, true)}</td></tr>`).join('') || '<tr><td colspan="4">No topics yet. Start the first one.</td></tr>'}</tbody></table>
        ${member ? `<form data-new-topic style="margin-top:16px"><h3>Start a topic</h3>
          <p><label for="ttitle">Topic title</label><br><input id="ttitle" maxlength="120" required style="width:100%"></p>
          <p><label for="tbody">Your post</label><br><textarea id="tbody" rows="4" maxlength="5000" required style="width:100%"></textarea></p>
          <p><button class="btn btn-primary">Post topic</button></p></form>` : signInLine()}`;
    }
  } else {
    const r = await api('forums');
    if (r.offline || !r.ok) return false;
    html = `<table><thead><tr><th scope="col">Forum</th><th scope="col">Topics</th><th scope="col">Last post</th></tr></thead>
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
  box().addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = new URLSearchParams(location.search);
    const msg = $('[data-forum-msg]');
    let r;
    if (e.target.matches('[data-new-topic]')) {
      r = await api(`forums/${p.get('forum')}`, { method: 'POST', body: { title: $('#ttitle').value, body: $('#tbody').value } });
      if (r.ok) { location.search = here({ topic: r.data.topicId }); return; }
    } else if (e.target.matches('[data-reply-live]')) {
      r = await api(`topics/${p.get('topic')}`, { method: 'POST', body: { body: $('#rbody').value } });
      if (r.ok) { await show(); return; }
    }
    if (r && !r.ok) msg.textContent = say(r);
  });
});
