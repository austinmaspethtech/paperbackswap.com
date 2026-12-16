// More feeling: limits, the US tile map, and seasonal banners. Shared by the server and the pages.
// See docs/features/more-feeling.md.

export const THANKS = { min: 2, max: 500, days: 60 };          // a thank-you note: length, and how long after arrival
export const STORIES = { min: 20, max: 1500, onHome: 3 };      // Club Stories
export const STAFF_PROFILE = { blurbMin: 10, blurbMax: 600 };

/** One line of member text: no control characters, spaces tidied, cut to `max`. */
export function cleanText(s, max) {
  return String(s ?? '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

/** Each value once, in the order first seen. */
export function uniqueInOrder(list) {
  const seen = new Set();
  return list.filter((x) => (x && !seen.has(x) ? (seen.add(x), true) : false));
}

export const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'Washington, D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  PR: 'Puerto Rico', GU: 'Guam', VI: 'U.S. Virgin Islands', AS: 'American Samoa', MP: 'Northern Mariana Islands', AA: 'Armed Forces (Americas)', AE: 'Armed Forces (Europe)', AP: 'Armed Forces (Pacific)',
};
export const stateName = (s) => STATE_NAMES[s] || s;

// A simple tile map: one square per state, roughly where it sits. [row, column].
export const TILES = {
  AK: [0, 0], ME: [0, 10],
  WI: [1, 5], VT: [1, 9], NH: [1, 10],
  WA: [2, 0], ID: [2, 1], MT: [2, 2], ND: [2, 3], MN: [2, 4], IL: [2, 5], MI: [2, 6], NY: [2, 8], MA: [2, 9],
  OR: [3, 0], NV: [3, 1], WY: [3, 2], SD: [3, 3], IA: [3, 4], IN: [3, 5], OH: [3, 6], PA: [3, 7], NJ: [3, 8], CT: [3, 9], RI: [3, 10],
  CA: [4, 0], UT: [4, 1], CO: [4, 2], NE: [4, 3], MO: [4, 4], KY: [4, 5], WV: [4, 6], VA: [4, 7], MD: [4, 8], DE: [4, 9],
  AZ: [5, 1], NM: [5, 2], KS: [5, 3], AR: [5, 4], TN: [5, 5], NC: [5, 6], SC: [5, 7], DC: [5, 8],
  OK: [6, 3], LA: [6, 4], MS: [6, 5], AL: [6, 6], GA: [6, 7],
  HI: [7, 0], TX: [7, 3], FL: [7, 8],
};

/** The 50 states (DC, territories and military mail count as "beyond the fifty"). */
export const FIFTY = Object.keys(TILES).filter((s) => s !== 'DC');
export const BEYOND = ['DC', 'PR', 'VI', 'GU', 'AS', 'MP', 'AA', 'AE', 'AP'];
/** Extra tiles under the map for territories and military mail (APO/FPO). */
const EXTRA_TILES = { GU: [8, 0], MP: [8, 1], AS: [8, 2], APO: [8, 5], PR: [8, 8], VI: [8, 9] };
const MILITARY = ['AA', 'AE', 'AP'];

/**
 * The tile map as SVG. Visited states are filled yellow with their stop number; the rest are pale.
 * Decorative (aria-hidden): always show the states as text next to it too.
 */
export function usMapSvg(states = [], { size = 26, label = 'Map', beyond = false } = {}) {
  const on = new Set(states.map((x) => (MILITARY.includes(x) ? 'APO' : x)));
  const gap = 3, step = size + gap;
  const all = beyond ? { ...TILES, ...EXTRA_TILES } : TILES;
  const tiles = Object.entries(all).map(([s, [r, c]]) => {
    const hit = on.has(s);
    const x = c * step, y = r * step;
    return `<g><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="4"${hit ? ' class="on"' : ''}/>`
      + `<text x="${x + size / 2}" y="${y + size / 2 + 4}" text-anchor="middle"${hit ? ' class="on"' : ''}>${s}</text></g>`;
  }).join('');
  const rows = beyond ? 9 : 8;
  return `<svg class="us-map" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${11 * step} ${rows * step}" width="${11 * step}" height="${rows * step}" aria-hidden="true" focusable="false" data-map="${label}">${tiles}</svg>`;
}

/** "Montana, then Kansas, then Ohio" */
export function statesSentence(states) {
  const names = states.map(stateName);
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ---------- Seasonal touches ----------
// Small banners, one at a time, by date (month-day, inclusive). The member can close one for the season.
export const SEASONS = [
  { id: 'new-year', from: '01-01', to: '01-10', text: 'Happy New Year from the club. A fresh year, a fresh To Be Read pile.', link: { label: 'Look back at your Year in Books', path: '/year-in-books/' } },
  { id: 'spring', from: '03-20', to: '04-15', text: 'Spring cleaning? The books you’ve finished could be someone’s next favorite.', link: { label: 'Post a book', path: '/bookshelf/' } },
  { id: 'summer', from: '06-15', to: '08-15', text: 'Summer reading season is here. Beach bag, porch swing or library chair, we’ve got you covered.', link: { label: 'Browse books', path: '/find/' } },
  { id: 'autumn', from: '09-22', to: '10-24', text: 'Sweater weather and a long book. Happy autumn from all of us.', link: null },
  { id: 'spooky', from: '10-25', to: '10-31', text: 'A spooky read for a dark night? Members are swapping their favorite ghost stories.', link: { label: 'Talk books', path: '/community/' } },
  { id: 'thanks', from: '11-20', to: '11-30', text: 'Thank you for being part of the club. Every book you mail makes someone’s day.', link: null },
  { id: 'year-end', from: '12-10', to: '12-31', text: 'Your Year in Books is ready: every book that came your way this year.', link: { label: 'See your Year in Books', path: '/year-in-books/' } },
];

/** The banner for a date, if any: { ...season, key } where key is unique per season and year. */
export function seasonFor(date = new Date()) {
  const md = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const s = SEASONS.find((x) => md >= x.from && md <= x.to);
  return s ? { ...s, key: `${s.id}-${date.getFullYear()}` } : null;
}

/** "12 days", "5 months", "2 years and 3 months" for how long a member waited. */
export function waitPhrase(days) {
  const d = Math.max(0, Math.round(Number(days) || 0));
  const p = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (d < 45) return p(Math.max(d, 1), 'day');
  const months = Math.round(d / 30.4);
  if (months < 24) return p(months, 'month');
  const y = Math.floor(months / 12), m = months % 12;
  return m ? `${p(y, 'year')} and ${p(m, 'month')}` : p(y, 'year');
}

// ---------- The club map (Liese, Dec 16) ----------
const escMap = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const listStates = (list) => list.map((x) => `${escMap(stateName(x.state))} (${x.books})`).join(', ');

/** Both maps, with the states written out (the maps themselves are decorative). */
export function clubMapHtml({ sent = [], received = [], sentStates = 0, receivedStates = 0, of = 50 } = {}) {
  const half = (title, list, count, verb, none) => `<div class="club-map-half"><h3>${title}</h3>
    <p class="map-count"><strong>${count}</strong> of ${of} states</p>
    ${usMapSvg(list.map((x) => x.state), { beyond: true, label: title })}
    <p>${list.length ? `${verb}: ${listStates(list)}.` : none}</p></div>`;
  return `<div class="club-map">${half('Where your books went', sent, sentStates, 'Books you mailed arrived in', 'Mail a book and its state lights up here.')}
    ${half('Where your books came from', received, receivedStates, 'Books came to you from', 'When a book arrives from another member, their state lights up here.')}</div>`;
}
