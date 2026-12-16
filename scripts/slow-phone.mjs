// Speed budget (C37): open pages the way a slow phone on a weak signal would (Lighthouse's
// "Slow 4G": 150 ms round trips, 1.6 Mbit/s down, CPU 4x slower) and report when the main content
// shows (Largest Contentful Paint). Serves dist/ locally with gzip, like Cloudflare. Not run in CI
// (timings vary); run `node scripts/slow-phone.mjs` after `npm run build`. Goal: under 2.5 s.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const dist = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  let p = join(dist, decodeURIComponent(req.url.split('?')[0]));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  const type = TYPES[extname(p)] || 'application/octet-stream';
  const body = readFileSync(p);
  const squeeze = /text|javascript|svg/.test(type);
  res.writeHead(200, { 'content-type': type, ...(squeeze ? { 'content-encoding': 'gzip' } : {}) });
  res.end(squeeze ? gzipSync(body) : body);
}).listen(0);
const port = server.address().port;

const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/find/', '/book/to-kill-a-mockingbird/', '/member-card/', '/wish-list/', '/help/', '/press/', '/community/'];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, isMobile: true });
const out = [];
for (const path of PAGES) {
  const page = await ctx.newPage();
  // Outside covers aren't ours to time; leave them out so the numbers are about our pages.
  await page.route(/covers\.openlibrary\.org|youtube/, (r) => r.abort());
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}${path}`, { waitUntil: 'load' });
  const load = Date.now() - t0;
  const lcp = await page.evaluate(() => new Promise((done) => {
    let last = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) last = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => done(Math.round(last)), 300);
  }));
  out.push({ path, lcp, load });
  await page.close();
}
await browser.close();
server.close();
for (const r of out) console.log(`${r.lcp <= 2500 ? 'ok  ' : 'SLOW'} ${r.path}: main content ${(r.lcp / 1000).toFixed(1)} s, fully loaded ${(r.load / 1000).toFixed(1)} s`);
