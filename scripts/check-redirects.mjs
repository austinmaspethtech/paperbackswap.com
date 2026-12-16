// Launch list C33: check the old-site redirects against Daniel's list of the most-visited old URLs (D5).
//   node scripts/check-redirects.mjs old-urls.txt
// The file holds one old URL or path per line (a CSV works too: the first column is used). For each,
// it prints where the new site sends it, and lists the ones with no rule (they'd land on Not Found).
// Never fetches anything: it runs the same redirect rules the Worker uses.
import { readFileSync, existsSync } from 'node:fs';
import { legacyRedirect } from '../src/server/redirects.js';

const file = process.argv[2];
if (!file || !existsSync(file)) { console.error('Usage: node scripts/check-redirects.mjs <file of old URLs>'); process.exit(1); }
const lines = readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.split(',')[0].trim().replace(/^"|"$/g, '')).filter((l) => l && !/^url$/i.test(l));
const missing = [];
let ok = 0;
for (const raw of lines) {
  const url = /^https?:/i.test(raw) ? raw : `https://www.paperbackswap.com${raw.startsWith('/') ? '' : '/'}${raw}`;
  const r = legacyRedirect(url);
  const path = new URL(url).pathname;
  // Anything the rules don't know goes to Home as a catch-all: count that as missing too.
  if (r && !(r.to === '/' && !/^\/(index\.(php|html?))?$/i.test(path))) { ok++; console.log(`${r.status}  ${raw}  ->  ${r.to}`); } else missing.push(raw);
}
console.log(`\n${ok} of ${lines.length} old URLs redirect.`);
if (missing.length) { console.log(`No rule yet, so they fall back to Home or Not Found (${missing.length}):\n  ${missing.join('\n  ')}`); process.exit(2); }
