// Click-through check: the built site (dist/) plus the real API on an in-memory Postgres (PGlite),
// driven by a browser as Sample members. Run after `npm run build`: `node scripts/e2e.mjs`.
// Needs Playwright with Chromium (CI installs it; nothing here touches a real database or the live site).
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import { freshDb } from '../tests/helpers/pgdb.js';
import { handle } from '../src/server/api.js';
import { outboxMailer } from '../src/server/mail.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dist = new URL('../dist/', import.meta.url).pathname;
const PORT = Number(process.env.E2E_PORT || 8097);
const B = `http://127.0.0.1:${PORT}/`;

// ---------- Sample data ----------
const h = await freshDb();
const db = h.db;
const rosa = await h.member('rosa', { credits: 5 });
const sam = await h.member('sam', { credits: 1 });
await db.query(`UPDATE members SET email = 'sample-reader@example.test', first_name = 'Rosa', nickname = 'SampleRosa' WHERE id = $1`, [rosa]);
await db.query(`UPDATE members SET email = 'sample-sender@example.test', first_name = 'Sam', nickname = 'SampleSam', is_staff = true WHERE id = $1`, [sam]);
for (const id of [rosa, sam]) await db.query(`INSERT INTO member_addresses (member_id, line1, city, state, zip) VALUES ($1, '1 Sample Lane', 'Sampleton', 'GA', '30000')`, [id]);
const [w] = await db.query(`INSERT INTO works (title, author) VALUES ('To Kill a Mockingbird', 'Harper Lee') RETURNING id`);
await db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ('9780061120084', $1, 'paperback')`, [w.id]);
await h.post(sam, '9780061120084');
await db.query(`INSERT INTO causes (slug, name, description) VALUES ('sample', 'Sample: School libraries', 'Sample cause.')`);

// ---------- Server ----------
const mailer = outboxMailer(db);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, B);
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await handle(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' && chunks.length ? Buffer.concat(chunks) : undefined }),
      { db, mailer, fetch: async () => new Response('{}', { status: 404 }) });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let p = join(dist, decodeURIComponent(url.pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404, { 'content-type': 'text/html' }); res.end(readFileSync(join(dist, '404.html'))); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// ---------- The walk ----------
const failures = [];
const check = (what, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${detail}`}`); if (!ok) failures.push(what); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
// Covers come from Open Library; not needed here.
await page.route(/covers\.openlibrary\.org/, (r) => r.abort());
const errors = [];
page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
page.on('dialog', (d) => d.accept());
const text = async (sel) => (await page.innerText(sel)).replace(/\s+/g, ' ');
const settle = () => page.waitForLoadState('networkidle');
const go = async (path) => { await page.goto(B + path); await settle(); };

async function signIn(email) {
  await go('sign-in/');
  await page.fill('#email', email);
  await page.click('[data-step=email] button');
  await page.waitForSelector('text=/code: \\d{6}/');
  const code = (await page.innerText('main')).match(/code: (\d{6})/)[1];
  await page.fill('#code', code);
  await Promise.all([page.waitForURL(/\/library-card\/(index\.html)?$/), page.click('[data-step=code] button[type=submit]')]);
  await settle();
}
async function signOut() { await Promise.all([page.waitForURL(/\/index\.html$/), page.click('text=Sign out')]); await settle(); }

try {
  await go('sign-in/');
  check('guests see no numbers strip', await page.isHidden('[data-glance]'));

  await signIn('sample-reader@example.test');
  await go('');
  check('home greets the signed-in member', (await text('h1')).includes('Rosa') || (await text('h1')).includes('SampleRosa'));
  check('strip shows real credits', (await text('[data-glance]')).includes('Book Credits: 5'));

  await go('book/to-kill-a-mockingbird/');
  await page.waitForSelector('[data-order]:not([hidden])');
  await page.click('[data-order]');
  check('ordering asks first', (await text('[data-msg]')).includes('Request To Kill a Mockingbird for 1 Book Credit'));
  await page.click('[data-yes]');
  await page.waitForSelector('text=Requested.');
  await page.waitForFunction(() => document.querySelector('[data-g="credits"]').textContent === '4');
  check('strip refreshes after ordering', true);

  await go('account/');
  await page.fill('#a-city', 'Sampleville');
  await page.click('[data-address] button');
  await page.waitForSelector('[data-msg]:not([hidden])');
  check('address saves', (await text('[data-msg]')).startsWith('Saved'));
  await page.click('[data-vacation]');
  await page.waitForSelector('[data-vacation-band]:not([hidden])');
  check('Vacation Hold band shows', true);
  await page.click('[data-vacation]');
  await page.waitForSelector('[data-vacation-band][hidden]', { state: 'attached' });

  await go('giving/');
  await page.waitForSelector('[data-give]:not([hidden])');
  await page.fill('#g-amount', '1');
  await page.click('[data-give] button');
  await page.waitForSelector('text=Thank you.');
  check('giving works', true);

  await signOut();
  await signIn('sample-sender@example.test');
  await go('library-card/');
  await page.click('button:has-text("I can mail it")');
  await page.waitForSelector('text=Print the Wrapper');
  check('sender sees the address after yes', (await text('[data-live-tosend]')).includes('1 Sample Lane'));
  await page.click('[data-to="mailed"]');
  await page.waitForSelector('text=has been told it’s on the way');
  check('mailed book stays on the sender’s card', (await text('[data-live-tosend]')).includes('Waiting for SampleRosa'));

  await go('messages/?to=SampleRosa');
  await page.fill('#m-subject', 'Sample: on its way');
  await page.fill('#m-body', 'Sample hello');
  await page.click('[data-compose] button[type=submit]');
  await page.waitForSelector('text=Sent. Thank you.');
  check('message sends by nickname', true);

  await signOut();
  await signIn('sample-reader@example.test');
  await page.waitForSelector('[data-g-wrap="unread"]:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('strip shows the new message', (await text('[data-glance]')).includes('1 new message'));
  await go('library-card/');
  await page.click('[data-problem]');
  await page.check('input[value=odor]');
  await page.click('[data-to="received_with_problem"]');
  await page.waitForSelector('text=Thank you for telling us');
  check('problem report sends', true);

  await signOut();
  await signIn('sample-sender@example.test');
  await go('staff/');
  await page.waitForSelector('text=Problem report');
  await page.fill('[data-treply]', 'Sample: sorry about that.');
  await page.click('[data-ticket][data-status=answered]');
  await settle();
  await signOut();
  await signIn('sample-reader@example.test');
  await go('help/');
  await page.waitForSelector('[data-mine]:not([hidden])');
  check('member reads the staff reply on Help', (await text('[data-mine]')).includes('Sample: sorry about that.'));

  await go('history/');
  await page.waitForSelector('[data-member-area]:not([hidden])');
  check('history lists the request', (await text('[data-ledger]')).includes('Requested a book'));

  await go('nope/deeper/');
  check('404 page works at any depth', (await page.getAttribute('nav a', 'href')).startsWith('/'));

  check('no page errors', errors.length === 0, errors.join(' | '));
  const wide = [];
  for (const path of ['', 'find/', 'library-card/', 'wish-list/', 'account/', 'messages/', 'community/', 'help/', 'staff/', 'book/to-kill-a-mockingbird/']) {
    await go(path);
    if ((await page.evaluate(() => document.documentElement.scrollWidth)) > 375) wide.push(path || '/');
  }
  check('nothing wider than a 375px phone', wide.length === 0, wide.join(', '));
} catch (e) {
  failures.push(e.message);
  console.error(e);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.error(`\n${failures.length} click-through check(s) failed.`); process.exit(1); }
console.log('\nClick-through checks passed.');
process.exit(0);
