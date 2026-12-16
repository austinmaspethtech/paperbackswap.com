// The pin-and-string map (Austin, Dec 16): a real US map, like a corkboard map with push-pins, and string
// from the member's home state to every state their books went to or came from. States only, never an address.
// The SVG is a picture; the same facts are always written out next to it for screen readers and keyboards.
import { STATE_PATHS, STATE_PINS } from './us-states.js';
import { stateName } from './feeling.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Places with no outline on the map get a labeled pin in the open water at the bottom right.
const BEYOND_PINS = { PR: [868, 520], VI: [908, 520], GU: [868, 568], AS: [908, 568], MP: [948, 568], APO: [948, 520] };
const MILITARY = ['AA', 'AE', 'AP'];
const key = (s) => (MILITARY.includes(s) ? 'APO' : s);
const where = (s) => STATE_PINS[s] || BEYOND_PINS[s] || null;
const label = (s) => (s === 'APO' ? 'Military mail (APO/FPO)' : stateName(s));

/** A gentle string sag between two pins (a quadratic curve that droops a little). */
function string(a, b) {
  const [x1, y1] = a, [x2, y2] = b;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const len = Math.hypot(x2 - x1, y2 - y1);
  return `M${x1},${y1} Q${Math.round(mx)},${Math.round(my + Math.min(60, len * 0.18))} ${x2},${y2}`;
}

function pin([x, y], cls, i, text, n = '') {
  return `<g class="pin ${cls}" style="--i:${i}" data-pin="${esc(text)}"><title>${esc(text)}</title>`
    + `<line x1="${x}" y1="${y}" x2="${x + 3}" y2="${y + 9}" class="needle"/>`
    + `<circle cx="${x}" cy="${y - 4}" r="8" class="head"/><circle cx="${x - 2.5}" cy="${y - 6.5}" r="2.5" class="shine"/>`
    + (n ? `<text x="${x}" y="${y - 1}" text-anchor="middle" class="pin-n">${esc(n)}</text>` : '') + '</g>';
}

/**
 * The member's map: outgoing (books you mailed) and incoming (books that came to you), with string from
 * your home state. sent/received: [{ state, books, list: [{ title, isbn }] }].
 */
export function pinMapSvg({ home = null, sent = [], received = [] } = {}) {
  const homeAt = home ? where(key(home)) : null;
  const visited = new Set([...sent, ...received].map((x) => key(x.state)));
  const lands = Object.entries(STATE_PATHS).map(([s, d]) => `<path d="${d}" class="land${visited.has(s) ? ' visited' : ''}${s === home ? ' home' : ''}"/>`).join('');
  const beyond = [...visited].filter((s) => BEYOND_PINS[s]).map((s) => { const [x, y] = BEYOND_PINS[s]; return `<text x="${x}" y="${y + 22}" text-anchor="middle" class="beyond-label">${s}</text>`; }).join('');
  const strings = [], pins = [];
  let i = 0;
  const add = (list, dir) => {
    for (const x of list) {
      const k = key(x.state), at = where(k);
      if (!at) continue;
      // Incoming and outgoing pins in the same state sit side by side.
      const p = dir === 'got' ? [at[0] + 7, at[1] + 3] : [at[0] - 5, at[1]];
      const what = `${label(k)}: ${x.books} ${x.books === 1 ? 'book' : 'books'} ${dir === 'sent' ? 'you mailed there' : 'came to you from there'}`;
      if (homeAt && k !== key(home)) strings.push(`<path d="${dir === 'sent' ? string(homeAt, p) : string(p, homeAt)}" class="string ${dir}" style="--i:${i}" data-state="${esc(k)}" data-dir="${dir}"><title>${esc(what)}</title></path>`);
      pins.push(pin(p, dir, i++, what).replace('<g class="pin', `<g data-state="${esc(k)}" data-dir="${dir}" class="pin`));
    }
  };
  add(sent, 'sent');
  add(received, 'got');
  if (homeAt) pins.push(`<g class="pin home-pin"><title>Your home state: ${esc(label(home))}</title><rect x="${homeAt[0] - 9}" y="${homeAt[1] - 13}" width="18" height="18" rx="4" class="head"/><text x="${homeAt[0]}" y="${homeAt[1] + 1}" text-anchor="middle" class="pin-n">★</text></g>`);
  const sum = `A map of the United States with pins: books went to ${sent.length} ${sent.length === 1 ? 'place' : 'places'} and came from ${received.length}.`;
  return `<svg class="pin-map" viewBox="0 0 975 610" role="img" aria-label="${esc(sum)}" focusable="false">`
    + `<rect width="975" height="610" class="board"/>${lands}${beyond}<g class="strings">${strings.join('')}</g><g class="pins">${pins.join('')}</g></svg>`;
}

const bookLinks = (list = [], root = '/') => list.map((b) => `<li><a href="${root}book/index.html?isbn=${esc(b.isbn)}"><em>${esc(b.title)}</em></a></li>`).join('');

/** The whole map block: tally, legend, the map, a caption that lists the books for a tapped pin, and the written list. */
export function memberMapHtml(m = {}, { root = '/' } = {}) {
  const { sent = [], received = [], sentStates = 0, receivedStates = 0, of = 50 } = m;
  const list = (items, dir) => items.map((x) => `<li><strong>${esc(label(key(x.state)))}</strong>: ${x.books} ${x.books === 1 ? 'book' : 'books'}
    <ul class="map-books">${bookLinks(x.list, root)}${x.books > (x.list?.length || 0) ? `<li class="muted">and ${x.books - x.list.length} more</li>` : ''}</ul></li>`).join('');
  return `<div class="map-tally"><p><span class="key key-sent" aria-hidden="true"></span> <strong>${sentStates}</strong> of ${of} states your books went to</p>
      <p><span class="key key-got" aria-hidden="true"></span> <strong>${receivedStates}</strong> of ${of} states books came to you from</p>
      ${m.home ? `<p><span class="key key-home" aria-hidden="true">★</span> Your home state</p>` : ''}</div>
    <div class="map-frame" data-pin-map>${pinMapSvg(m)}</div>
    <div class="map-caption" data-pin-caption aria-live="polite"><p class="muted">Tap or point at a pin or a string to see the books.</p></div>
    <details class="map-list"><summary>All the states, written out, with the books</summary>
      <h3>Where your books went (outgoing)</h3>${sent.length ? `<ul>${list(sent, 'sent')}</ul>` : '<p>Mail a book and a pin goes in its state.</p>'}
      <h3>Where your books came from (incoming)</h3>${received.length ? `<ul>${list(received, 'got')}</ul>` : '<p>When a book arrives from another member, a pin goes in their state.</p>'}
    </details>`;
}

/** Hover or tap a pin or string: the caption under the map lists those books with links. */
export function wirePinMap(box, m = {}, { root = '/' } = {}) {
  const cap = box.querySelector('[data-pin-caption]');
  const frame = box.querySelector('[data-pin-map]');
  if (!cap || !frame) return;
  const find = (dir, st) => (dir === 'sent' ? m.sent : m.received)?.find((x) => key(x.state) === st);
  const show = (e) => {
    const g = e.target.closest?.('[data-state]');
    if (!g) return;
    const x = find(g.dataset.dir, g.dataset.state);
    if (!x) return;
    frame.querySelectorAll('.lit').forEach((el) => el.classList.remove('lit'));
    frame.querySelectorAll(`[data-state="${g.dataset.state}"][data-dir="${g.dataset.dir}"]`).forEach((el) => el.classList.add('lit'));
    cap.innerHTML = `<p><span class="key key-${g.dataset.dir}" aria-hidden="true"></span> <strong>${esc(label(g.dataset.state))}</strong>: ${x.books} ${x.books === 1 ? 'book' : 'books'} ${g.dataset.dir === 'sent' ? 'you mailed there' : 'came to you from there'}</p><ul class="map-books">${bookLinks(x.list, root)}</ul>`;
  };
  frame.addEventListener('mouseover', show);
  frame.addEventListener('click', show);
}

/** The Live Swap Map: strings between states for books mailed (on the way) and books that arrived. */
export function liveMapSvg(flows = []) {
  const touched = new Set(flows.flatMap((f) => [key(f.from), key(f.to)]));
  const lands = Object.entries(STATE_PATHS).map(([s, d]) => `<path d="${d}" class="land${touched.has(s) ? ' visited' : ''}"/>`).join('');
  const strings = [], pins = new Map();
  flows.forEach((f, i) => {
    const a = where(key(f.from)), b = where(key(f.to));
    if (!a || !b) return;
    const dir = f.kind === 'mailed' ? 'sent' : 'got';
    const what = `${label(key(f.from))} to ${label(key(f.to))}: ${f.books} ${f.books === 1 ? 'book' : 'books'} ${f.kind === 'mailed' ? 'on the way' : 'arrived'}`;
    if (key(f.from) !== key(f.to)) strings.push(`<path d="${string(a, b)}" class="string ${dir}" style="--i:${i};stroke-width:${Math.min(1.5 + f.books * 0.5, 5)}"><title>${esc(what)}</title></path>`);
    for (const s of [key(f.from), key(f.to)]) if (!pins.has(s)) pins.set(s, pin(where(s), 'plain', pins.size, label(s)));
  });
  return `<svg class="pin-map" viewBox="0 0 975 610" role="img" aria-label="${esc(`A map of the United States with ${strings.length} strings between states.`)}" focusable="false">`
    + `<rect width="975" height="610" class="board"/>${lands}<g class="strings">${strings.join('')}</g><g class="pins">${[...pins.values()].join('')}</g></svg>`;
}

/** One copy's journey on book pages: pins numbered in the order it traveled, with string from stop to stop. */
export function journeySvg(states = []) {
  const stops = states.map((s) => [s, where(key(s))]).filter(([, at]) => at);
  const on = new Set(stops.map(([s]) => key(s)));
  const lands = Object.entries(STATE_PATHS).map(([s, d]) => `<path d="${d}" class="land${on.has(s) ? ' visited' : ''}"/>`).join('');
  const strings = stops.slice(1).map(([, at], i) => `<path d="${string(stops[i][1], at)}" class="string got" style="--i:${i}"/>`).join('');
  const pins = stops.map(([s, at], i) => pin(at, i === stops.length - 1 ? 'sent' : 'got', i, `Stop ${i + 1}: ${label(key(s))}`, String(i + 1))).join('');
  return `<svg class="pin-map" viewBox="0 0 975 610" role="img" aria-label="${esc(`A map of this copy's journey through ${stops.length} states.`)}" focusable="false">`
    + `<rect width="975" height="610" class="board"/>${lands}<g class="strings">${strings}</g><g class="pins">${pins}</g></svg>`;
}

export { label as placeLabel };

/** Just pins in states (Year in Books): outgoing or incoming colors, no counts. */
export function statePinsSvg(states = [], dir = 'sent') {
  const on = new Set(states.map(key));
  const lands = Object.entries(STATE_PATHS).map(([s, d]) => `<path d="${d}" class="land${on.has(s) ? ' visited' : ''}"/>`).join('');
  const pins = [...on].filter(where).map((s, i) => pin(where(s), dir, i, label(s))).join('');
  return `<div class="map-frame"><svg class="pin-map" viewBox="0 0 975 610" aria-hidden="true" focusable="false"><rect width="975" height="610" class="board"/>${lands}<g class="pins">${pins}</g></svg></div>`;
}
