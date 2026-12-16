// Shared pieces for the club-life pages: the Photo Album, Mailbox Day, Member Videos, Gatherings.
import { api, esc, say } from '../lib/api.js';

const root = () => document.documentElement.dataset.root || '/';
import { shrink } from './fun.js';
import { embedUrl } from '../lib/club-life.js';

/**
 * A photo field with the questions every club photo needs: a description (alt text),
 * whether people are in it, and if so, that everyone shown agreed.
 */
export function photoBox(id, { multiple = false, caption = true } = {}) {
  return `<p><label for="${id}">Choose ${multiple ? 'up to 3 photos' : 'a photo'}</label><br><input id="${id}" type="file" accept="image/jpeg,image/png,image/webp"${multiple ? ' multiple' : ''} required></p>
    <p><label for="${id}-alt">Describe the photo for members who can’t see it</label><br><input id="${id}-alt" maxlength="200" required style="width:100%"></p>
    ${caption ? `<p><label for="${id}-cap">A caption (optional)</label><br><input id="${id}-cap" maxlength="200" style="width:100%"></p>` : ''}
    <fieldset><legend>Are there people in the photo?</legend>
      <p><input type="radio" name="${id}-people" id="${id}-p-no" value="no" checked> <label for="${id}-p-no">No, just books, shelves or places</label></p>
      <p><input type="radio" name="${id}-people" id="${id}-p-yes" value="yes"> <label for="${id}-p-yes">Yes</label></p>
      <p data-consent="${id}" hidden><input type="checkbox" id="${id}-ok"> <label for="${id}-ok">Everyone in the photo said it’s fine to share it with the club</label></p>
    </fieldset>
    <p class="muted">We take out the hidden details phones add to photos (like location) before saving. The team looks at every photo before other members see it.</p>`;
}

export function wirePhotoBox(id) {
  const box = document.querySelector(`[data-consent="${id}"]`);
  document.querySelectorAll(`[name="${id}-people"]`).forEach((r) => r.addEventListener('change', () => { box.hidden = document.getElementById(`${id}-p-yes`).checked === false; }));
}

/** Read the chosen photos, shrunk in the browser, with the answers from photoBox. */
export async function readPhotoBox(id, max = 1) {
  const files = [...(document.getElementById(id).files || [])].slice(0, max);
  const alt = document.getElementById(`${id}-alt`).value;
  const caption = document.getElementById(`${id}-cap`)?.value || '';
  const people = document.getElementById(`${id}-p-yes`).checked ? 'yes' : 'no';
  const peopleOk = document.getElementById(`${id}-ok`).checked;
  const out = [];
  for (const f of files) {
    try { out.push({ data: await shrink(f), alt, caption, people, peopleOk }); } catch { /* unreadable: skipped */ }
  }
  return out;
}

export const photoSrc = (id) => `${root()}api/photos/${id}`;
const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export function photoCard(p) {
  return `<li class="album-photo"><figure><img src="${photoSrc(p.id)}" alt="${esc(p.alt || 'A photo from a member')}" loading="lazy">
    <figcaption>${p.caption ? `${esc(p.caption)}<br>` : ''}<span class="muted">${esc(p.by)}${p.gathering ? ` · ${esc(p.gathering)}` : ''}${p.on ? ` · ${day(p.on)}` : ''}</span></figcaption></figure></li>`;
}

export function haulCard(h) {
  const books = (h.books || []).map((b) => (b.isbn ? `<a href="${root()}book/index.html?isbn=${esc(b.isbn)}"><em>${esc(b.title)}</em></a>` : `<em>${esc(b.title)}</em>`));
  return `<li class="panel haul"><div class="post-photos">${(h.photos || []).map((p) => `<figure><img src="${photoSrc(p.id)}" alt="${esc(p.alt || 'Books that arrived')}" loading="lazy"></figure>`).join('')}</div>
    <p><strong>${esc(h.by)}’s Mailbox Day</strong> <span class="muted">${day(h.on)}</span></p>
    ${h.caption ? `<p>${esc(h.caption)}</p>` : ''}${books.length ? `<p class="muted">In this haul: ${books.join(', ')}</p>` : ''}</li>`;
}

/** A video waits behind a button: nothing loads from YouTube until a member presses play. */
export function videoCard(v) {
  return `<li class="panel video"><div class="video-box" data-video="${esc(v.youtubeId)}">
      <button type="button" class="btn btn-plain video-play" data-play>▶ Play <span class="skip">${esc(v.title)}</span></button>
      <p class="muted video-note">Plays from YouTube when you press play.</p></div>
    <p><strong>${esc(v.title)}</strong></p><p class="muted">${esc(v.by)}${v.kind === 'haul' ? ' · Book haul' : v.kind === 'review' ? ' · Book review' : ''}</p></li>`;
}

export function wireVideos(container) {
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]');
    if (!b) return;
    const box = b.closest('[data-video]');
    const f = document.createElement('iframe');
    f.src = embedUrl(box.dataset.video);
    f.title = b.textContent.replace('▶ Play', '').trim() || 'Member video';
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.allowFullscreen = true;
    f.loading = 'lazy';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    box.replaceChildren(f);
    f.focus();
  });
}

export { api, esc, say, root };
