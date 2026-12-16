// Static checks on the built site (dist/): noindex, robots.txt, internal links, alt text,
// labeled inputs, one h1 per page, and WCAG AA contrast for the theme token pairs design.md allows.
// Run after `npm run build`: node scripts/check-site.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const problems = [];
const pages = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.html')) pages.push(p);
  }
})(dist);

let links = 0;
for (const p of pages) {
  const html = readFileSync(p, 'utf8');
  const rel = p.slice(dist.length);
  if (!/<meta name="robots" content="noindex, nofollow"/.test(html)) problems.push(`${rel}: missing noindex`);
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) problems.push(`${rel}: has ${h1s} h1 headings`);
  for (const img of html.match(/<img\b[^>]*>/g) || []) if (!/\balt="/.test(img)) problems.push(`${rel}: img without alt`);
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/type="(hidden|submit|button)"/.test(attrs)) continue;
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    if (!id || !html.includes(`for="${id}"`)) problems.push(`${rel}: ${m[1]} without a label${id ? ` (#${id})` : ''}`);
  }
  for (const m of html.matchAll(/href="(\.{1,2}\/[^"#?]*|\/[^"#?]*)/g)) {
    links++;
    const target = m[1];
    const abs = target.startsWith('/') ? join(dist, target) : resolve(dirname(p), target);
    const file = abs.endsWith('/') || target.endsWith('/') ? join(abs, 'index.html') : abs;
    if (!existsSync(file)) problems.push(`${rel}: broken link ${target}`);
  }
}

// Titles must never be cut off: no ellipsis or line clamps anywhere in the CSS.
for (const f of readdirSync(join(dist, 'assets')).filter((x) => x.endsWith('.css'))) {
  const css = readFileSync(join(dist, 'assets', f), 'utf8');
  if (/text-overflow:\s*ellipsis|line-clamp/.test(css)) problems.push(`${f}: uses ellipsis or line-clamp, which can cut off book titles`);
}

const robots = existsSync(join(dist, 'robots.txt')) ? readFileSync(join(dist, 'robots.txt'), 'utf8') : '';
if (!/Disallow: \/\s*$/m.test(robots)) problems.push('robots.txt does not block everything');

// Contrast for the pairs the theme uses.
const lum = (hex) => {
  const c = hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pairs = [
  // Day (Dec 16): the current paperbackswap.com palette. Near-white page, light-blue panels, steel-blue headings.
  ['ink on page', '1F2937', 'F9FAFB'], ['ink on panel-blue', '1F2937', 'E6F2FF'], ['ink-soft on panel-blue', '27313E', 'E6F2FF'], ['ink on accent', '1F2937', '99CCFF'],
  ['heading on page', '336699', 'F9FAFB'], ['heading on panel-blue', '336699', 'E6F2FF'], ['heading on white', '336699', 'FFFFFF'],
  ['link on page', '1A5B8F', 'F9FAFB'], ['link on panel-blue', '1A5B8F', 'E6F2FF'], ['link on card', '1A5B8F', 'FFFDF8'], ['link on accent-soft', '1A5B8F', 'EEF5FC'],
  ['white on blue', 'FFFFFF', '0066CC'], ['white on blue (gloss end)', 'FFFFFF', '005EBC'], ['ink on blue-light', '1F2937', '87ABFC'],
  ['muted on page', '555C67', 'F9FAFB'], ['muted on panel-blue', '555C67', 'E6F2FF'], ['muted on surface', '555C67', 'EEF0F1'], ['muted on accent-soft', '555C67', 'EEF5FC'], ['ink on map-visit', '1F2937', 'DCEBFA'], ['visited on accent-soft', '551A8B', 'EEF5FC'],
  ['visited on panel-blue', '551A8B', 'E6F2FF'], ['error on panel-blue', 'CC0000', 'E6F2FF'],
  ['stamp blue on card', '1F4E8C', 'FFFDF8'], ['stamp red on card', '8A2F2F', 'FFFDF8'], ['stamp green on card', '2E5E3E', 'FFFDF8'],
  // Reading Lamp.
  ['lamp ink-soft on page', 'E8DFCF', '1C1A16'], ['lamp ink-soft on panel', 'E8DFCF', '25221C'], ['lamp ink on panel-blue', 'F4EDE0', '232B36'], ['lamp heading on panel-blue', '9DBDF5', '232B36'], ['lamp link on panel-blue', 'A9C8FF', '232B36'], ['lamp link on panel', 'A9C8FF', '25221C'],
  ['lamp muted on surface', 'C2B7A3', '2E2A22'], ['lamp visited on panel', 'D2B4F5', '25221C'], ['lamp error on panel', 'FF9A8F', '25221C'],
  ['lamp link on accent-soft', 'A9C8FF', '26303C'], ['lamp stamp red on panel', 'F0A29A', '25221C'], ['lamp ink on blue-light', '1A1A1A', '9DBDF5'],
  ['lamp muted on accent-soft', 'C2B7A3', '26303C'], ['lamp ink on accent-soft', 'F4EDE0', '26303C'],
];
for (const [name, fg, bg] of pairs) { const r = ratio(fg, bg); if (r < 4.5) problems.push(`contrast ${name}: ${r.toFixed(2)} (needs 4.5)`); }

console.log(`${pages.length} pages, ${links} internal links, ${pairs.length} color pairs checked.`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('All checks passed.');
