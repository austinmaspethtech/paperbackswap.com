// Staff Desk: club life. Thank-you credits, the mug list, Guestbook reports, videos, gatherings, Haul of the Week, Home figures.
import { me, api, say, esc } from '../lib/api.js';

const $ = (s) => document.querySelector(s);
const tell = (t) => { $('[data-life-msg]').textContent = t; };
const reason = (key, label = 'Reason (required)') => `<label for="${key}" class="skip">Reason</label><input id="${key}" placeholder="${label}" maxlength="200">`;
let mugOn = false;

async function load() {
  const r = await api('admin/club-life');
  if (!r.ok) return;
  const d = r.data;
  const st = d.standingThanks;
  $('[data-st-line]').textContent = `${st.givenThisMonth} of ${st.perMonth} given this month. Each is ${st.credits} Book Credit, once a year per member, given by hand.`;
  $('[data-st-list]').innerHTML = st.members.map((m) => `<li><strong>${esc(m.name)}</strong> (member ${m.memberId}) · ${esc(m.standing)} · ${m.swaps} swaps · thanked by ${m.people} members
    <br>${reason(`st-${m.memberId}`, 'A line for the member (required)')} <button type="button" class="btn btn-primary" data-st="${m.memberId}">Give the thank-you credit</button></li>`).join('') || '<li>Nobody is due one right now.</li>';
  mugOn = d.mugs.on;
  $('[data-mug-toggle]').textContent = mugOn ? 'Turn the mug list off' : 'Turn the mug list on';
  $('[data-mug-list]').innerHTML = mugOn
    ? d.mugs.members.map((m) => `<li><strong>${esc(m.name)}</strong> (member ${m.memberId}) · member since ${esc(m.since)}
      <br>${reason(`mug-${m.memberId}`, 'How it was sent (required)')} <button type="button" class="btn btn-primary" data-mug="${m.memberId}">Mark the mug sent</button></li>`).join('') || `<li>Nobody with ${d.mugs.years}+ years is waiting.</li>`
    : '<li>The list is off.</li>';
  $('[data-gb-queue]').innerHTML = d.guestbook.map((g) => `<li>“${esc(g.body)}” · ${esc(g.by)}, reported ${esc(g.reportedOn)}
    <br>${reason(`gb-${g.id}`)} <button type="button" class="btn btn-primary" data-gb="${g.id}" data-hide="true">Hide it</button> <button type="button" class="btn btn-plain" data-gb="${g.id}" data-hide="false">Keep it</button></li>`).join('') || '<li>Nothing reported.</li>';
  $('[data-video-queue]').innerHTML = d.videos.map((v) => `<li><strong>${esc(v.title)}</strong> · ${esc(v.by)} · sent ${esc(v.sentOn)}
    <br><a href="https://www.youtube.com/watch?v=${esc(v.youtubeId)}" target="_blank" rel="noopener noreferrer">Watch it on YouTube</a>
    <br>${reason(`vd-${v.id}`, 'Note (required to refuse)')} <button type="button" class="btn btn-primary" data-video="${v.id}" data-status="shown">Show it</button> <button type="button" class="btn btn-plain" data-video="${v.id}" data-status="not_shown">Don’t show</button></li>`).join('') || '<li>No videos waiting.</li>';
  $('[data-gathering-queue]').innerHTML = d.gatherings.map((g) => `<li><strong>${esc(g.title)}</strong> · ${esc(new Date(g.startsAt).toLocaleString('en-US'))}
    <br>${esc(g.venue)}, ${esc(g.city)}, ${esc(g.state)} · planned by ${esc(g.host)}${g.details ? `<br>${esc(g.details)}` : ''}
    <br>${reason(`gt-${g.id}`, 'Note (optional)')} <button type="button" class="btn btn-primary" data-gathering="${g.id}" data-status="shown">Show it</button> <button type="button" class="btn btn-plain" data-gathering="${g.id}" data-status="not_shown">Don’t show</button></li>`).join('') || '<li>No gatherings waiting.</li>';
  const sel = $('[data-stat-ids]');
  if (!sel.options.length) sel.innerHTML = d.stats.map((x) => `<option value="${esc(x.id)}">${esc(x.label)} (now ${esc(x.value)})</option>`).join('');
  const h = await api('hauls');
  $('[data-haul-pick]').innerHTML = (h.ok ? h.data.slice(0, 8) : []).map((x) => `<li><strong>${esc(x.by)}</strong>’s haul · ${esc(x.on)}${x.caption ? ` · “${esc(x.caption)}”` : ''}
    <br>${reason(`hw-${x.id}`, 'A line for Home (required)')} <button type="button" class="btn btn-primary" data-haul="${x.id}">Make it Haul of the Week</button></li>`).join('') || '<li>No hauls shown yet.</li>';
}

me().then((m) => {
  if (!m?.member?.isStaff) return;
  load();
  const post = async (path, body, ok) => { const r = await api(path, { method: 'POST', body }); tell(r.ok ? ok : say(r)); if (r.ok) load(); };
  const note = (id) => $(`#${id}`)?.value || '';
  document.querySelector('#life-h').closest('section').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.st) post(`admin/standing-thanks/${ds.st}`, { note: note(`st-${ds.st}`) }, 'Thank-you credit given and logged.');
    else if (ds.mug) post(`admin/mugs/${ds.mug}`, { note: note(`mug-${ds.mug}`) }, 'Marked sent and logged.');
    else if ('mugToggle' in ds) post('admin/mug-list', { on: !mugOn, note: mugOn ? 'Turned off' : 'Turned on' }, mugOn ? 'The mug list is off.' : 'The mug list is on.');
    else if (ds.gb) post(`admin/guestbook/${ds.gb}`, { hide: ds.hide === 'true', note: note(`gb-${ds.gb}`) }, 'Done, and logged.');
    else if (ds.video) post(`admin/videos/${ds.video}`, { status: ds.status, note: note(`vd-${ds.video}`) }, 'Done, and logged.');
    else if (ds.gathering) post(`admin/gatherings/${ds.gathering}`, { status: ds.status, note: note(`gt-${ds.gathering}`) }, 'Done, and logged.');
    else if (ds.haul) post(`admin/haul-of-week/${ds.haul}`, { note: note(`hw-${ds.haul}`) }, 'Chosen for this week, and logged.');
  });
  $('[data-stat-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    await post('admin/home-stats', { id: $('#hs-id').value, value: $('#hs-value').value, note: $('#hs-note').value }, 'Saved and logged.');
  });
});
