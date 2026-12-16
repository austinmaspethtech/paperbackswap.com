// A book page on the real site: live copies, who has it, place in line, ordering with a confirm step,
// Wish List, Reminder List / TBR Pile / Books I've Read, and member reviews.
import { me, api, say, esc, when, onMe } from '../lib/api.js';
import { smilies, reactionBar, wireReactions } from './fun.js';

const $ = (s) => document.querySelector(s);
const root = () => document.documentElement.dataset.root;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const stars = (n) => `<span aria-hidden="true">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span><span class="skip">${n} of 5 stars</span>`;

/** liveBook({ isbn, title, audio }) — call once the page knows the book. */
export async function liveBook({ isbn, title, audio = false }) {
  const msg = $('[data-msg]');
  const orderBtn = $('[data-order]');
  const wishBtn = $('[data-wish]');
  const cost = audio ? 2 : 1;
  let m = await me();
  let st;

  const draw = async () => {
    const r = await api(`books/${isbn}/status`);
    if (!r.ok || !r.data.known) return false;
    st = r.data;
    $('[data-avail]').textContent = st.openRequest ? 'You’ve requested this one. Follow it on your Library Card.'
      : st.copiesFree > 0 ? `${plural(st.copiesFree, 'copy', 'copies')} on members’ shelves right now.`
      : 'No copies right now. Add it to your Wish List and we’ll offer you the next one posted.';
    const w = $('[data-waiting]');
    if (w) w.textContent = st.waiting ? `${plural(st.waiting, 'member is', 'members are')} waiting for this one${st.onWishList ? ` besides you` : ''}. If it’s on your shelf, someone would love it.` : '';
    const holders = $('[data-holders]');
    if (holders) {
      holders.hidden = !st.holders.length;
      holders.querySelector('ul').innerHTML = st.holders.map((h) => `<li>${esc(h.name)}${h.since ? `, member since ${h.since}` : ''}${h.home?.length ? ` (${esc(h.home.join(', '))})` : ''}${h.note ? `. Condition: “${esc(h.note)}”` : ''}</li>`).join('');
    }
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
    const who = st.holders[0]?.name || 'The member who has it';
    msg.dataset.keep = '1';
    msg.innerHTML = `<div class="confirm"><p>Request <em>${esc(title)}</em> for ${plural(cost, 'Book Credit')}? ${esc(who)} will be asked to mail it.</p>
      <p><button type="button" class="btn btn-primary" data-yes>Yes, request it</button> <button type="button" class="btn btn-plain" data-no>Not yet</button></p></div>`;
    msg.querySelector('[data-yes]').focus();
  });
  msg.addEventListener('click', async (e) => {
    if (e.target.closest('[data-no]')) { msg.textContent = ''; return; }
    if (e.target.closest('[data-order-instead]')) { orderBtn.click(); return; }
    if (e.target.closest('[data-wish-anyway]')) { await wish(); return; }
    if (!e.target.closest('[data-yes]')) return;
    e.target.disabled = true;
    const who = st.holders[0]?.name || 'The member who has it';
    const r = await api(`books/${isbn}/order`, { method: 'POST' });
    msg.innerHTML = r.ok ? `Requested. ${esc(who)} has 4 days to say yes, and we’ll tell you when it’s on its way. <a href="${root()}library-card/index.html">See it on your Library Card</a>.` : esc(say(r));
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
