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
  ['ink-soft on white', '333333', 'FFFFFF'], ['ink-soft on cream', '333333', 'FFFFCC'], ['ink on yellow', '000000', 'FFCC33'],
  ['link on white', '004A94', 'FFFFFF'], ['link on cream', '004A94', 'FFFFCC'], ['link on yellow', '004A94', 'FFCC33'],
  ['white on blue', 'FFFFFF', '0066CC'], ['white on blue (gloss end)', 'FFFFFF', '005EBC'], ['ink on blue-light', '000000', '87ABFC'],
  ['muted on white', '595959', 'FFFFFF'], ['muted on grey', '595959', 'F4F4F4'], ['stamp text on yellow-soft', '004A94', 'FEDC71'],
  ['visited on cream', '551A8B', 'FFFFCC'], ['error on cream', 'CC0000', 'FFFFCC'],
];
for (const [name, fg, bg] of pairs) { const r = ratio(fg, bg); if (r < 4.5) problems.push(`contrast ${name}: ${r.toFixed(2)} (needs 4.5)`); }

console.log(`${pages.length} pages, ${links} internal links, ${pairs.length} color pairs checked.`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('All checks passed.');
