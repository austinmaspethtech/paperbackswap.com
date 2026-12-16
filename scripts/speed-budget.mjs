// Speed budget (launch list C37): every page must stay light enough to open quickly on a slow phone.
// For each built page: the page itself plus every stylesheet and script it loads up front (following
// static imports; the barcode reader and other `import()`s load only when used), compressed as Cloudflare
// sends them, plus our own pictures that load right away. Run by `npm run check` after the build. Budgets in KB (gzip):
const PAGE_BUDGET = 80;    // most pages (about 30 KB of it is the classic logo, used as-is)
const BIG_PAGES = { '/press/': 130 }; // 561 press stories on one page
const SCRIPT_BUDGET = 50;  // any one script or stylesheet
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = resolve('dist');
const at = (page, href) => (href.startsWith('/') ? join(dist, href) : resolve(dirname(page), href));
const gz = (file) => gzipSync(readFileSync(file)).length;
const pages = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n.endsWith('.html')) pages.push(p);
  }
})(dist);

const graphCache = new Map();
function jsGraph(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  // Static imports only: `import ... from "./x.js"`, `import "./x.js"`, `export ... from "./x.js"`.
  for (const m of src.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^'"();]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g)) {
    jsGraph(resolve(dirname(file), m[1]), seen);
  }
  return seen;
}

const problems = [];
const rows = [];
const assetSize = new Map();
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  const files = new Set();
  for (const m of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) files.add(at(page, m[1]));
  for (const m of html.matchAll(/<script type="module" src="([^"]+)"/g)) {
    const f = at(page, m[1]);
    if (!graphCache.has(f)) graphCache.set(f, jsGraph(f));
    for (const x of graphCache.get(f)) files.add(x);
  }
  // Our own pictures that load right away (the logo); lazy ones and outside covers load as you scroll.
  for (const m of html.matchAll(/<img\s[^>]*>/g)) {
    const src = m[0].match(/src="([^"]+)"/)?.[1];
    if (src && !/^(https?:|data:)/.test(src) && !/loading="lazy"/.test(m[0])) files.add(at(page, src.split('?')[0]));
  }
  let total = gz(page);
  for (const f of files) {
    if (!assetSize.has(f)) assetSize.set(f, gz(f));
    total += assetSize.get(f);
  }
  const url = '/' + relative(dist, page).replace(/index\.html$/, '').replace(/\\/g, '/');
  const kb = Math.round(total / 1024);
  rows.push([url, kb]);
  const budget = BIG_PAGES[url] ?? PAGE_BUDGET;
  if (kb > budget) problems.push(`${url} is ${kb} KB compressed (budget ${budget} KB)`);
}
for (const [f, size] of assetSize) {
  if (size / 1024 > SCRIPT_BUDGET) problems.push(`${relative(dist, f)} is ${Math.round(size / 1024)} KB compressed (budget ${SCRIPT_BUDGET} KB)`);
}
rows.sort((a, b) => b[1] - a[1]);
console.log(`Speed budget: ${pages.length} pages. Heaviest: ${rows.slice(0, 5).map(([u, k]) => `${u} ${k} KB`).join(', ')}.`);
if (problems.length) {
  console.error('Over the speed budget:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('All pages within the speed budget.');
