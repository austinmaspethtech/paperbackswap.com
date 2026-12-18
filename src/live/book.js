// A book page on the real site: live copies, who has it, place in line, ordering with a confirm step,
// Wish List, Reminder List / TBR Pile / Books I've Read, and member reviews.
import { me, api, say, esc, when, onMe } from '../lib/api.js';
import { smilies, reactionBar, wireReactions } from './fun.js';
import { statesSentence } from '../lib/feeling.js';
import { journeySvg } from '../lib/pinmap.js';

const $ = (s) => document.querySelector(s);
const root = () => document.documentElement.dataset.root;
const FORMAT = { paperback: 'Paperback', hardcover: 'Hardcover', audio_cd: 'Audio book', other: 'Other edition' };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const stars = (n) => `<span aria-hidden="true">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span><span class="skip">${n} of 5 stars</span>`;

// Where a well-traveled copy has been: states only, with a small tile map (C: more feeling).
async function travel(ids) {
  if (!ids.length) return;
  const r = await api(`copies/travel?ids=${ids.join(',')}`);
  if (!r.ok) return;
  for (const [id, t] of Object.entries(r.data)) {
    const at = document.querySelector(`[data-travel="${id}"]`);
    if (!at || !t.states.length) continue;
    const many = t.states.length > 1;
    at.innerHTML = many
      ? `This copy has traveled through ${t.states.length} states: ${esc(statesSentence(t.states))}, ${t.homes} homes in all.`
      : `This copy has been to ${t.homes} homes in the club, all in ${esc(statesSentence(t.states))}.`;
    if (many) at.insertAdjacentHTML('afterend', `<details class="travel"><summary>See its journey on the map</summary><div class="map-frame">${journeySvg(t.states)}</div><p class="muted">A numbered pin for each stop, with string from one home to the next. States only, in the order it traveled. We never show where a member lives.</p></details>`);
  }
}

/** liveBook({ isbn, title, audio }) — call once the page knows the book. */
export async function liveBook({ isbn, title, audio = false }) {
  const msg = $('[data-msg]');
  const orderBtn = $('[data-order]');
  const wishBtn = $('[data-wish]');
  const cost = audio ? 2 : 1;
  let m = await me();
  let st;

  let more = { copies: [] };
  // Editions, series and the copies a member can pick (C23).
  const extras = async () => {
    const r = await api(`books/${isbn}/more`);
    if (!r.ok || !r.data.known) return;
    more = r.data;
    const holders = $('[data-holders]');
    if (holders) {
      holders.hidden = !more.copies.length;
      const canOrder = m && !st.openRequest;
      holders.querySelector('ul').innerHTML = more.copies.map((h) => `<li><strong>${esc(h.name)}</strong>${h.since ? `, member since ${h.since}` : ''}${h.home?.length ? ` (${esc(h.home.join(', '))})` : ''}
        <br>${esc(FORMAT[h.format] || 'Copy')}${h.largePrint ? ', large print' : ''}${h.note ? `. Condition: “${esc(h.note)}”` : '. No condition note.'}
        ${h.homes > 1 ? `<br><span class="muted" data-travel="${h.id}">This copy has been to ${h.homes} homes in the club.</span>` : ''}
        ${canOrder ? `<br><button type="button" class="btn btn-plain" data-copy="${h.id}">Order This Copy</button>` : ''}</li>`).join('');
    }
    travel(more.copies.filter((c) => c.homes > 1).map((c) => c.id));
    const eds = $('[data-editions]');
    if (eds) {
      const others = more.editions.filter((e) => !e.isThis);
      eds.querySelector('[data-edition-list]').innerHTML = others.map((e) => `<li><a href="${root()}book/index.html?isbn=${e.isbn}">${esc(FORMAT[e.format] || 'Edition')}${e.largePrint ? ', large print' : ''}, ISBN ${e.isbn}</a>: ${e.free ? plural(e.free, 'copy', 'copies') + ' free now' : 'none on shelves'}</li>`).join('');
      eds.querySelector('[data-edition-list]').hidden = !others.length;
      const form = eds.querySelector('[data-formats]');
      form.hidden = !(m && more.wishFormats !== undefined);
      if (!form.hidden && !form.dataset.wired) {
        form.dataset.wired = '1';
        for (const box of form.querySelectorAll('[name=f]')) box.checked = !more.wishFormats || more.wishFormats.includes(box.value);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const picked = [...form.querySelectorAll('[name=f]:checked')].map((b) => b.value);
          const out = form.querySelector('[data-formats-msg]');
          if (!picked.length) { out.textContent = 'Tick at least one edition.'; return; }
          const r = await api(`works/${more.workId}/wish-formats`, { method: 'POST', body: { formats: picked } });
          out.textContent = r.ok ? (r.data.formats ? `Saved. We’ll offer you only ${r.data.formats.map((f) => FORMAT[f].toLowerCase()).join(' or ')} copies.` : 'Saved. Any edition will do.') : say(r);
        });
      }
      eds.hidden = !others.length && form.hidden;
    }
    const ser = $('[data-series]');
    if (ser && more.series) {
      const s = more.series;
      ser.hidden = false;
      $('[data-series-title]').textContent = s.no ? `Book ${s.no} in the ${s.name} series` : `Part of the ${s.name} series`;
      $('[data-series-next]').innerHTML = s.next ? `Next up: <a href="${root()}book/index.html?isbn=${s.next.isbn}"><em>${esc(s.next.title)}</em></a>${s.next.onShelf ? ', and a copy is on a shelf now.' : s.next.wished ? ', already on your Wish List.' : '.'}` : '';
      $('[data-series-list]').innerHTML = s.books.map((b) => `<li${b.no ? ` value="${b.no}"` : ''}>${b.isThis ? `<strong><em>${esc(b.title)}</em></strong> (this book)` : `<a href="${root()}book/index.html?isbn=${b.isbn}"><em>${esc(b.title)}</em></a>`}${b.wished ? ' · on your Wish List' : ''}${!b.isThis && b.onShelf ? ' · on a shelf now' : ''}</li>`).join('');
    }
  };
  const draw = async () => {
    const r = await api(`books/${isbn}/status`);
    if (!r.ok || !r.data.known) return false;
    st = r.data;
    $('[data-avail]').textContent = st.openRequest ? 'You’ve requested this one. Follow it on your Member Card.'
      : st.copiesFree > 0 ? `${plural(st.copiesFree, 'copy', 'copies')} on members’ shelves right now.`
      : 'No copies right now. Add it to your Wish List and we’ll offer you the next one posted.';
    const w = $('[data-waiting]');
    if (w) w.textContent = st.waiting ? `${plural(st.waiting, 'member is', 'members are')} waiting for this one${st.onWishList ? ` besides you` : ''}. If it’s on your shelf, someone would love it.` : '';
    await extras();
    orderBtn.hidden = !m || !(st.copiesFree > 0) || !!st.openRequest;
    wishBtn.hidden = !m || st.onWishList || !!st.openRequest;
    if (m && !(st.copiesFree > 0)) $('[data-cost]').textContent = '';
    else if (m) $('[data-cost]').textContent = `Uses ${plural(cost, 'Book Credit')}${m.member.level === 'alacarte' ? ' and a 99¢ Swap Fee' : ''}. You have ${m.glance.credits}.`;
    else $('[data-cost]').innerHTML = `<a href="${root()}sign-in/index.html">Sign in</a> to order this book or add it to your Wish List.`;
    if (st.onWishList && !msg.dataset.keep) msg.textContent = `It’s on your Wish List. You’re #${st.place} in line.`;
    return true;
  };
  if (!(await draw())) return false;
  onMe((fresh) => { if (fresh) { m = fresh; draw(); } });

  // Order: a confirm step first, naming the member who'll mail it.
  orderBtn.addEventListener('click', () => {
    const directed = m?.member?.level === 'standard' || m?.member?.level === 'limited';
    const who = directed ? 'your sender' : (st.holders[0]?.name || 'The member who has it');
    msg.dataset.keep = '1';
    msg.innerHTML = `<div class="confirm"><p>Request <em>${esc(title)}</em> for ${plural(cost, 'Book Credit')}? ${directed ? 'Directed Delivery will choose the closest, quickest sender with the best record, and ask them to mail it.' : `${esc(who)} will be asked to mail it.`}</p>
      <p><label for="req-note">A note for ${esc(who)} (optional)</label><br><textarea id="req-note" rows="2" maxlength="500" style="width:100%" placeholder="Say hello, or anything they should know"></textarea></p>
      <p><button type="button" class="btn btn-primary" data-yes>Yes, request it</button> <button type="button" class="btn btn-plain" data-no>Not yet</button></p></div>`;
    msg.querySelector('[data-yes]').focus();
  });
  // Order This Copy: the member picks a particular copy (its edition and condition).
  $('[data-holders]')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const c = more.copies.find((x) => String(x.id) === b.dataset.copy);
    if (!c) return;
    msg.dataset.keep = '1';
    msg.innerHTML = `<div class="confirm"><p>Request ${esc(c.name)}’s ${esc(FORMAT[c.format] || 'copy')} of <em>${esc(title)}</em> for ${plural(c.format === 'audio_cd' ? 2 : 1, 'Book Credit')}?</p>
      <p><label for="req-note">A note for ${esc(c.name)} (optional)</label><br><textarea id="req-note" rows="2" maxlength="500" style="width:100%" placeholder="Say hello, or anything they should know"></textarea></p>
      <p><button type="button" class="btn btn-primary" data-yes-copy="${c.id}">Yes, request this copy</button> <button type="button" class="btn btn-plain" data-no>Not yet</button></p></div>`;
    msg.querySelector('[data-yes-copy]').focus();
    msg.scrollIntoView({ block: 'nearest' });
  });
  msg.addEventListener('click', async (e) => {
    const y = e.target.closest('[data-yes-copy]');
    if (!y) return;
    y.disabled = true;
    const r = await api('requests', { method: 'POST', body: { copyId: Number(y.dataset.yesCopy), note: $('#req-note')?.value.trim() || undefined } });
    msg.innerHTML = r.ok ? `Requested. They have 4 days to say yes, and we’ll tell you when it’s on its way. <a href="${root()}member-card/index.html">See it on your Member Card</a>.` : esc(say(r));
    draw();
  });
  msg.addEventListener('click', async (e) => {
    if (e.target.closest('[data-no]')) { msg.textContent = ''; return; }
    if (e.target.closest('[data-order-instead]')) { orderBtn.click(); return; }
    if (e.target.closest('[data-wish-anyway]')) { await wish(); return; }
    if (!e.target.closest('[data-yes]')) return;
    e.target.disabled = true;
    const directed = m?.member?.level === 'standard' || m?.member?.level === 'limited';
    const who = directed ? 'Your sender' : (st.holders[0]?.name || 'The member who has it');
    const r = await api(`books/${isbn}/order`, { method: 'POST', body: { note: $('#req-note')?.value.trim() || undefined } });
    msg.innerHTML = r.ok ? `Requested. ${esc(who)} has 4 days to say yes, and we’ll tell you when it’s on its way. <a href="${root()}member-card/index.html">See it on your Member Card</a>.` : esc(say(r));
    draw();
  });

  async function wish() {
    const r = await api(`books/${isbn}/wish`, { method: 'POST' });
    msg.dataset.keep = '1';
    msg.innerHTML = r.ok ? (r.data.place ? `On your Wish List. You’re #${r.data.place} in line.` : `It’s on your Wish List, and a copy is being offered to you now. <a href="${root()}wish-list/index.html">Answer the offer</a>.`) : esc(say(r));
    draw();
  }
  wishBtn.addEventListener('click', () => {
    if (st.copiesFree > 0) {
      msg.dataset.keep = '1';
      msg.innerHTML = `<div class="confirm"><p>A copy is available now. Would you like to order it instead?</p>
        <p><button type="button" class="btn btn-primary" data-order-instead>Order it</button> <button type="button" class="btn btn-plain" data-wish-anyway>Add to my Wish List anyway</button></p></div>`;
      return;
    }
    wish();
  });

  // Lists.
  const lists = $('[data-lists]');
  if (lists && m) {
    lists.hidden = false;
    lists.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-list]');
      if (!b) return;
      const r = await api('lists', { method: 'POST', body: { list: b.dataset.list, workId: st.workId } });
      const names = { reminder: 'your Reminder List. We’ll email you when someone posts it', tbr: 'your TBR Pile', read: 'Books I’ve Read' };
      msg.dataset.keep = '1';
      msg.innerHTML = r.ok ? `Added to ${names[b.dataset.list]}. <a href="${root()}my-lists/index.html">See my lists</a>` : esc(say(r));
    });
  }

  // Reviews.
  const box = $('[data-reviews]');
  if (box) await reviews(box, st.workId, m);
  return true;
}

async function reviews(box, workId, m) {
  box.hidden = false;
  const list = box.querySelector('[data-review-list]');
  const load = async () => {
    const r = await api(`works/${workId}/reviews`);
    if (!r.ok) return;
    const d = r.data;
    box.querySelector('[data-review-summary]').textContent = d.ratings ? `${d.average.toFixed(1)} out of 5 from ${plural(d.ratings, 'member')}.` : 'No reviews yet. Be the first to say what you thought.';
    const myName = m ? (m.member.nickname || m.member.firstName) : null;
    const marked = m ? new Set((await api(`works/${workId}/my-helpful`)).data?.reviewIds || []) : new Set();
    const helpful = (x) => {
      const n = x.helpful ? ` <span class="muted" data-helpful-n="${x.id}">${plural(x.helpful, 'member')} found this helpful</span>` : ` <span class="muted" data-helpful-n="${x.id}"></span>`;
      if (!m || !x.body || x.by === myName) return x.helpful ? `<br>${n}` : '';
      return `<br><button type="button" class="btn btn-plain mark-btn" data-helpful="${x.id}" aria-pressed="${marked.has(x.id)}" aria-label="Mark ${esc(x.by)}’s review helpful">${marked.has(x.id) ? '✓ Helpful' : 'Helpful'}</button>${n}`;
    };
    const rx = d.reviews.length ? (await api(`reactions?kind=review&ids=${d.reviews.map((x) => x.id).join(',')}`)).data || {} : {};
    list.innerHTML = d.reviews.map((x) => `<li>${stars(x.rating)} <strong>${esc(x.by)}</strong> <span class="muted">${when(x.on)}</span>${x.body ? `<br><span style="white-space:pre-line">${smilies(esc(x.body))}</span>` : ''}${helpful(x)}${reactionBar('review', x.id, rx[x.id], !!m, !!m && x.by === myName)}</li>`).join('');
  };
  await load();
  wireReactions(list, (t) => { box.querySelector('[data-review-msg]').textContent = t; });
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-helpful]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    const r = await api(`reviews/${b.dataset.helpful}/helpful`, { method: 'POST', body: { on } });
    if (!r.ok) { box.querySelector('[data-review-msg]').textContent = say(r); return; }
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? '✓ Helpful' : 'Helpful';
    const n = list.querySelector(`[data-helpful-n="${b.dataset.helpful}"]`);
    if (n) n.textContent = r.data.helpful ? `${plural(r.data.helpful, 'member')} found this helpful` : '';
  });
  const form = box.querySelector('[data-review-form]');
  if (!m || !form) return;
  form.hidden = false;
  const mine = await api(`works/${workId}/my-review`);
  if (mine.ok && mine.data.review) {
    form.querySelector('[name="rating"]').value = String(mine.data.review.rating);
    form.querySelector('[name="body"]').value = mine.data.review.body || '';
    form.querySelector('[data-remove-review]').hidden = false;
  }
  const out = box.querySelector('[data-review-msg]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await api(`works/${workId}/review`, { method: 'POST', body: { rating: form.rating.value, body: form.body.value } });
    out.textContent = r.ok ? 'Thank you. Your review is up.' : say(r);
    if (r.ok) { form.querySelector('[data-remove-review]').hidden = false; load(); }
  });
  form.querySelector('[data-remove-review]').addEventListener('click', async () => {
    const r = await api(`works/${workId}/review/remove`, { method: 'POST' });
    out.textContent = r.ok ? 'Your review is removed.' : say(r);
    if (r.ok) { form.reset(); form.querySelector('[data-remove-review]').hidden = true; load(); }
  });
}
