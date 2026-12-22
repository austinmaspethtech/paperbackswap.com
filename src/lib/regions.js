// The club's 11 regions, the same groups the old Member Stat Tracker used. Members see only region totals:
// never a breakdown by sex or age, and never a count under MIN_SHOWN (a small number could point at a person).
import { STATE_PATHS, STATE_PINS } from './us-states.js';

export const MIN_SHOWN = 25;
export const MIN_SWAPS = 5; // a region is named "most active" only with at least this many books finished

export const REGIONS = [
  { id: 1, name: 'New England', states: ['ME', 'VT', 'NH', 'MA', 'RI', 'CT'] },
  { id: 2, name: 'New York', states: ['NY'] },
  { id: 3, name: 'Mid-Atlantic', states: ['PA', 'NJ', 'DE', 'MD', 'DC', 'VA', 'WV'] },
  { id: 4, name: 'Southeast', states: ['KY', 'TN', 'NC', 'SC', 'MS', 'AL', 'GA', 'FL'] },
  { id: 5, name: 'Great Lakes', states: ['MN', 'WI', 'MI', 'IL', 'IN', 'OH'] },
  { id: 6, name: 'South Central', states: ['NM', 'TX', 'OK', 'AR', 'LA'] },
  { id: 7, name: 'Plains', states: ['NE', 'KS', 'IA', 'MO'] },
  { id: 8, name: 'Mountain North', states: ['MT', 'ND', 'SD', 'WY', 'CO', 'UT'] },
  { id: 9, name: 'California, Nevada, Arizona, Hawaii', states: ['CA', 'NV', 'AZ', 'HI'] },
  { id: 10, name: 'Pacific Northwest and Alaska', states: ['WA', 'OR', 'ID', 'AK'] },
  { id: 11, name: 'Everywhere else', states: [] }, // territories, military mail (APO/FPO) and anything not above
];

const BY_STATE = new Map(REGIONS.flatMap((r) => r.states.map((s) => [s, r.id])));
/** The region a state belongs to; anything not listed (PR, APO, a blank) is region 11. */
export const regionOf = (state) => BY_STATE.get(String(state || '').trim().toUpperCase()) || 11;

/**
 * Turns raw counts into what members may see. counts: { [regionId]: activeMembers }; swaps: { [regionId]: books
 * finished this month }. A region under MIN_SHOWN keeps its place on the list but its number is left out, and it
 * can't be the "most active" region. The total adds up the shown regions only.
 */
export function regionSummary(counts = {}, swaps = {}, { min = MIN_SHOWN, minSwaps = MIN_SWAPS } = {}) {
  const regions = REGIONS.map((r) => {
    const members = Number(counts[r.id]) || 0;
    const shown = members >= min;
    return { id: r.id, name: r.name, states: r.states, shown, members: shown ? members : null, _swaps: shown ? Number(swaps[r.id]) || 0 : 0 };
  });
  // The total adds up only the regions shown, so subtracting can't reveal a hidden region's count.
  const total = regions.reduce((a, r) => a + (r.members || 0), 0);
  const top = regions.filter((r) => r._swaps >= minSwaps).sort((a, b) => b._swaps - a._swaps || a.id - b.id)[0] || null;
  regions.forEach((r) => delete r._swaps); // per-region swap counts are never published, only the winner
  return { total, regions, mostActive: top ? { id: top.id, name: top.name, swaps: swaps[top.id] } : null };
}

// Label spot for each region: the middle of its states on the main map (Alaska and Hawaii sit in the inset).
const LABEL_AT = Object.fromEntries(REGIONS.filter((r) => r.states.length).map((r) => {
  const pts = r.states.filter((s) => s !== 'AK' && s !== 'HI' && STATE_PINS[s]).map((s) => STATE_PINS[s]);
  return [r.id, [Math.round(pts.reduce((a, p) => a + p[0], 0) / pts.length), Math.round(pts.reduce((a, p) => a + p[1], 0) / pts.length)]];
}));

const tier = (n, max) => (n == null ? 0 : Math.min(4, 1 + Math.floor((n / (max || 1)) * 3.999)));

/** The region map: each state shaded by its region's count (darker = more members), a numbered tag on each region. */
export function regionMapSvg(summary) {
  const byId = new Map(summary.regions.map((r) => [r.id, r]));
  const max = Math.max(1, ...summary.regions.map((r) => r.members || 0));
  const lands = Object.entries(STATE_PATHS).map(([s, d]) => {
    const r = byId.get(regionOf(s));
    return `<path d="${d}" class="land region-t${tier(r.members, max)}" data-region="${r.id}"/>`;
  }).join('');
  const tags = summary.regions.filter((r) => LABEL_AT[r.id]).map((r) => {
    const [x, y] = LABEL_AT[r.id];
    const what = r.shown ? `Region ${r.id}, ${r.name}: ${r.members.toLocaleString('en-US')} active members` : `Region ${r.id}, ${r.name}: count not shown`;
    return `<g class="region-tag" data-region="${r.id}"><title>${what}</title><circle cx="${x}" cy="${y}" r="20"/><text x="${x}" y="${y + 8}" text-anchor="middle">${r.id}</text></g>`;
  }).join('');
  const shown = summary.regions.filter((r) => r.shown).length;
  return `<svg class="pin-map region-map" viewBox="0 0 975 610" role="img" aria-label="A map of the United States in 10 numbered regions, shaded by active members. The numbers are written out below the map." focusable="false" data-shown="${shown}">`
    + `<rect width="975" height="610" class="board"/>${lands}<g>${tags}</g></svg>`;
}
