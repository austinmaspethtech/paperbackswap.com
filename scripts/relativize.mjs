// After `astro build`: make /_astro/ asset paths relative so dist/ works from any folder.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
const dist = new URL('../dist/', import.meta.url).pathname;
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!p.endsWith('.html')) continue;
    let rel = relative(dirname(p), dist) || '.';
    const html = readFileSync(p, 'utf8').replace(/(src|href)="\/assets\//g, `$1="${rel}/assets/`);
    writeFileSync(p, html);
  }
})(dist);
