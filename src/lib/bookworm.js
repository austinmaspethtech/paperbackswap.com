// The Bookworm drawing: a little worm that gets longer (and better read) as a member earns Stamps.
// Plain SVG in the club's colors, decorative only: the page always says the stage in words beside it.
const BLUE = '#0066CC', YELLOW = '#FFCC33', INK = '#1a1a1a', CREAM = '#FFF8E1';

/** SVG markup for a Bookworm stage (1 to 6). */
export function bookwormSvg(stage = 1, size = 120) {
  const s = Math.max(1, Math.min(6, Number(stage) || 1));
  if (s === 1) {
    // An egg on an open book.
    return `<svg viewBox="0 0 120 80" width="${size}" height="${Math.round(size * 2 / 3)}" aria-hidden="true" focusable="false">
      ${book(60, 66)}
      <ellipse cx="60" cy="40" rx="15" ry="19" fill="${CREAM}" stroke="${BLUE}" stroke-width="3"/>
      <path d="M50 38 l5 -4 l5 4 l5 -4 l5 4" fill="none" stroke="${BLUE}" stroke-width="2"/>
    </svg>`;
  }
  const segs = s + 1; // 3 to 7 body segments
  const r = 9, gap = 13;
  const width = 40 + segs * gap + 26;
  const parts = [];
  for (let i = 0; i < segs; i++) {
    const x = 22 + i * gap;
    const y = 48 - Math.round(Math.sin(i * 1.1) * 5);
    parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? YELLOW : '#FFE08A'}" stroke="${BLUE}" stroke-width="2.5"/>`);
  }
  const hx = 22 + segs * gap + 4, hy = 38;
  const head = `<circle cx="${hx}" cy="${hy}" r="14" fill="${YELLOW}" stroke="${BLUE}" stroke-width="3"/>
    <circle cx="${hx + 5}" cy="${hy - 3}" r="2.2" fill="${INK}"/>
    <path d="M${hx + 1} ${hy + 6} q5 4 10 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
  const glasses = s >= 4 ? `<circle cx="${hx + 5}" cy="${hy - 3}" r="5" fill="none" stroke="${INK}" stroke-width="1.8"/><path d="M${hx - 9} ${hy - 4} L${hx} ${hy - 3}" stroke="${INK}" stroke-width="1.8"/>` : '';
  const cap = s >= 6 ? `<path d="M${hx - 14} ${hy - 13} L${hx} ${hy - 21} L${hx + 14} ${hy - 13} L${hx} ${hy - 6} Z" fill="${BLUE}"/><path d="M${hx + 10} ${hy - 13} v9" stroke="${YELLOW}" stroke-width="2"/>` : '';
  const littleBook = s >= 3 ? `<rect x="${hx + 10}" y="${hy + 8}" width="14" height="11" rx="1.5" fill="${BLUE}"/><path d="M${hx + 17} ${hy + 8} v11" stroke="${CREAM}" stroke-width="1.5"/>` : '';
  // Same height at every stage (size * 2/3), so a bigger Bookworm is visibly longer.
  const h = Math.round(size * 2 / 3);
  return `<svg viewBox="0 0 ${width + 14} 80" width="${Math.round(h * (width + 14) / 80)}" height="${h}" aria-hidden="true" focusable="false">
    ${parts.join('')}${head}${glasses}${cap}${littleBook}
  </svg>`;
}

function book(cx, cy) {
  return `<path d="M${cx - 34} ${cy - 8} q17 -6 34 0 q17 -6 34 0 v12 q-17 -6 -34 0 q-17 -6 -34 0 Z" fill="${CREAM}" stroke="${BLUE}" stroke-width="3"/>
    <path d="M${cx} ${cy - 8} v12" stroke="${BLUE}" stroke-width="2"/>`;
}
