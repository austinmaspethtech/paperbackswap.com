// The Book Passport: a member's Stamps as a booklet of real-looking passport stamps, each dated and
// "issued" at a place in the club (Post Office, Reading Room, Review Desk…). Pure markup, used by the
// Stamps page and the Member Card, in the preview and on the real site. Replaces the Bookworm (Dec 16).
import { PLACES, PASSPORT, STAMPS } from './rewards.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** "10 DEC 2026", the way a passport stamp prints it. */
export const stampDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
/** A steady little tilt for each Stamp, so a page looks hand-stamped but never jumps around. */
const tilt = (id) => ((([...String(id)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 11) + 11) % 11) - 5;

/** One stamp. `s` is { id, name, group, on } (place, shape and ink come from the group). */
export function stampHtml(s) {
  const p = PLACES[s.group] || { place: 'Club House', shape: 'round', ink: 'blue' };
  return `<li class="pstamp pstamp-${p.shape} ink-${p.ink}" style="--tilt:${tilt(s.id)}deg" data-stamp="${esc(s.id)}">`
    + `<span class="pl">${esc(p.place)}</span><strong>${esc(s.name)}</strong>${s.on ? `<span class="dt">${stampDate(s.on)}</span>` : ''}</li>`;
}

/**
 * The whole booklet: a cover line and pages of six. Empty spaces on the last page invite the next Stamp.
 * stamps: earned, oldest first is nicest. Options: holder (nickname), issued (YYYY-MM-DD), standing (name).
 */
export function passportHtml(stamps = [], { holder = '', issued = null, standing = null } = {}) {
  const list = [...stamps].sort((a, b) => String(a.on || '9999').localeCompare(String(b.on || '9999')));
  const pages = [];
  for (let i = 0; i < Math.max(1, list.length); i += PASSPORT.perPage) pages.push(list.slice(i, i + PASSPORT.perPage));
  const last = pages[pages.length - 1];
  const empty = Math.max(0, PASSPORT.perPage - last.length);
  return `<div class="passport">
    <div class="passport-cover"><span class="small">PaperBackSwap</span><span class="title">Book Passport</span>
      <span class="small">${holder ? `Issued to ${esc(holder)}` : 'Issued to every member'}${issued ? ` · ${stampDate(issued)}` : ''}</span>
      <span class="small">${list.length} of ${STAMPS.length} Stamps${standing ? ` · ${esc(standing)}` : ''}</span></div>
    ${pages.map((pg, i) => `<section class="passport-page" aria-label="Page ${i + 1} of ${pages.length}">
      <p class="page-no" aria-hidden="true">${i + 1}</p>
      <ul class="passport-stamps">${pg.map(stampHtml).join('')}${i === pages.length - 1 ? '<li class="pstamp-empty" aria-hidden="true"></li>'.repeat(empty) : ''}</ul>
    </section>`).join('')}
  </div>`;
}
