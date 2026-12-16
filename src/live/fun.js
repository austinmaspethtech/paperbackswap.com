// Shared pieces for the forums and reviews: emoji reactions, the Smilies picker and photo uploads.
import { api, say, esc } from '../lib/api.js';
import { REACTIONS, SMILIES, PHOTOS, withSmilies } from '../lib/community-fun.js';

const root = () => document.documentElement.dataset.root || '/';
export const smilies = (escaped) => withSmilies(escaped, root());

/** A row of reaction buttons (signed in) or just the counts (guests). */
export function reactionBar(kind, id, data = { counts: {}, mine: [] }, signedIn = false, own = false) {
  if (own) signedIn = false; // your own post or review: counts only
  const items = REACTIONS.map((r) => {
    const n = data.counts?.[r.id] || 0;
    const on = (data.mine || []).includes(r.id);
    if (!signedIn) return n ? `<span class="react-count" title="${esc(r.label)}"><span aria-hidden="true">${r.emoji}</span> ${n}<span class="skip"> ${esc(r.label)}</span></span>` : '';
    return `<button type="button" class="react-btn" data-react="${kind}:${id}:${r.id}" aria-pressed="${on}" title="${esc(r.label)}"><span aria-hidden="true">${r.emoji}</span> <span data-n>${n || ''}</span><span class="skip">${esc(r.label)}${n ? `, ${n}` : ''}</span></button>`;
  }).join('');
  return items ? `<div class="reactions" role="group" aria-label="Reactions">${items}</div>` : '';
}

/** Handle clicks on reaction buttons anywhere inside `container`. */
export function wireReactions(container, onError = () => {}) {
  container.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-react]');
    if (!b) return;
    const [kind, id, emoji] = b.dataset.react.split(':');
    const on = b.getAttribute('aria-pressed') !== 'true';
    const r = await api(`${kind}s/${id}/react`, { method: 'POST', body: { emoji, on } });
    if (!r.ok) { onError(say(r)); return; }
    const bar = b.closest('.reactions');
    for (const x of REACTIONS) {
      const btn = bar.querySelector(`[data-react="${kind}:${id}:${x.id}"]`);
      if (!btn) continue;
      const n = r.data.counts?.[x.id] || 0;
      btn.setAttribute('aria-pressed', String((r.data.mine || []).includes(x.id)));
      btn.querySelector('[data-n]').textContent = n || '';
      btn.querySelector('.skip').textContent = `${x.label}${n ? `, ${n}` : ''}`;
    }
  });
}

/** The Smilies button and panel for a textarea. */
export function smiliePicker(textareaId) {
  return `<details class="smilie-picker"><summary>Add a smilie</summary><div class="smilie-grid">${SMILIES.map((s) =>
    `<button type="button" data-smilie="${s.id}" data-for="${textareaId}" title="${esc(s.label)}"><img src="${root()}smilies/${s.id}.svg" alt="${esc(s.label)}" width="40" height="40"></button>`).join('')}</div></details>`;
}
export function wireSmilies(container) {
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-smilie]');
    if (!b) return;
    const area = document.getElementById(b.dataset.for);
    if (!area) return;
    const code = `:${b.dataset.smilie}: `;
    const at = area.selectionStart ?? area.value.length;
    area.value = area.value.slice(0, at) + code + area.value.slice(area.selectionEnd ?? at);
    area.focus();
    area.selectionStart = area.selectionEnd = at + code.length;
  });
}

/** A file field for up to 3 photos, with a short description for each picture's alt text. */
export function photoField(id) {
  return `<p><label for="${id}">Add photos (up to ${PHOTOS.perPost}, optional)</label><br><input id="${id}" type="file" accept="image/jpeg,image/png,image/webp" multiple>
    <br><label for="${id}-alt">Describe the photo for members who can’t see it</label><br><input id="${id}-alt" maxlength="200" style="width:100%">
    <br><span class="muted">The team looks at every photo before other members see it.</span></p>`;
}

/** Shrink a picture in the browser to at most 1200px on its longest side, as a JPEG (base64). */
export async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, PHOTOS.maxSide / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  for (const q of [0.85, 0.7, 0.55, 0.4]) {
    const data = c.toDataURL('image/jpeg', q);
    if (data.length * 0.75 < PHOTOS.maxBytes) return data;
  }
  throw new Error('too_big');
}

/** Upload the chosen photos for a new post. Returns a message for the member, or ''. */
export async function uploadPhotos(postId, inputId) {
  const input = document.getElementById(inputId);
  const files = [...(input?.files || [])].slice(0, PHOTOS.perPost);
  if (!files.length) return '';
  const alt = document.getElementById(`${inputId}-alt`)?.value || '';
  let sent = 0;
  for (const f of files) {
    let data;
    try { data = await shrink(f); } catch { continue; }
    const r = await api(`posts/${postId}/photos`, { method: 'POST', body: { data, alt } });
    if (r.ok) sent++;
    else return say(r);
  }
  return sent ? `Thank you. ${sent === 1 ? 'Your photo' : `Your ${sent} photos`} will show once the team has had a look.` : 'That photo couldn’t be read. Try a JPEG or PNG.';
}

/** Photos on a post. A waiting photo shows only to its owner and staff, with a note. */
export function photoStrip(photos = []) {
  if (!photos.length) return '';
  return `<div class="post-photos">${photos.map((p) => `<figure><img src="${root()}api/photos/${p.id}" alt="${esc(p.alt || 'Photo from a member')}" loading="lazy">${p.status === 'pending' ? '<figcaption class="muted">Waiting for the team to look at it. Only you and the team can see it for now.</figcaption>' : ''}</figure>`).join('')}</div>`;
}
