// Click-through check: the built site (dist/) plus the real API on an in-memory Postgres (PGlite),
// driven by a browser as Sample members. Run after `npm run build`: `node scripts/e2e.mjs`.
// Needs Playwright with Chromium (CI installs it; nothing here touches a real database or the live site).
import http from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import { freshDb } from '../tests/helpers/pgdb.js';
import { handle } from '../src/server/api.js';
import { outboxMailer } from '../src/server/mail.js';
import { requestCopy, moveRequestTo } from '../src/server/club.js';
import { PAGE_HEADERS } from '../src/server/headers.js';

const require = createRequire(import.meta.url);
const playwright = require('playwright');
const BROWSER = process.env.E2E_BROWSER || 'chromium'; // chromium, firefox or webkit (Safari's engine)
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
// C23: a Sample series, so the book page shows "Book 1 in the series" and what comes next.
await db.query(`UPDATE works SET series = 'Sample Maycomb', series_no = 1 WHERE id = $1`, [w.id]);
const [wNext] = await db.query(`INSERT INTO works (title, author, series, series_no) VALUES ('Sample Maycomb Two', 'Sample Author', 'Sample Maycomb', 2) RETURNING id`);
await db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ('9790000009989', $1, 'paperback')`, [wNext.id]);
await db.query(`INSERT INTO causes (slug, name, description) VALUES ('sample', 'Sample: School libraries', 'Sample cause.')`);
// Stamps and the Honor Roll: both members have been in the club a while; Sam is on the Honor Roll,
// has a review on the book and a forum topic that Rosa can mark helpful and thank.
await db.query(`UPDATE members SET joined_on = '2020-01-01' WHERE id IN ($1, $2)`, [rosa, sam]);
await db.query(`UPDATE members SET honor_roll = true WHERE id = $1`, [sam]);
await db.query(`INSERT INTO reviews (work_id, member_id, rating, body) VALUES ($1, $2, 5, $3)`, [w.id, sam,
  'Sample review: I read this every few years and it gets better each time. Scout’s voice is the heart of it, and the courtroom chapters still hold up. A good one to pass along.']);
const [topicRow] = await db.query(`INSERT INTO forum_topics (forum_id, member_id, title) SELECT id, $1, 'Sample: what are you reading?' FROM forums WHERE slug = 'reading' RETURNING id`, [sam]);
await db.query(`INSERT INTO forum_posts (topic_id, member_id, body) VALUES ($1, $2, 'Sample: I just started a long mystery series. Any favorites?')`, [topicRow.id, sam]);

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
    const headers = Object.fromEntries(r.headers);
    // This test server is plain http on 127.0.0.1; WebKit refuses Secure cookies there (the real site is https).
    if (headers['set-cookie']) headers['set-cookie'] = headers['set-cookie'].replace(/; Secure/g, '');
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let p = join(dist, decodeURIComponent(url.pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  // Same security headers as the real site (minus HSTS on plain http), so a blocked script shows up here.
  const sec = Object.fromEntries(Object.entries(PAGE_HEADERS).filter(([k]) => k.toLowerCase() !== 'strict-transport-security'));
  if (!existsSync(p)) { res.writeHead(404, { ...sec, 'content-type': 'text/html' }); res.end(readFileSync(join(dist, '404.html'))); return; }
  res.writeHead(200, { ...sec, 'content-type': types[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// ---------- The walk ----------
const failures = [];
const check = (what, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${detail}`}`); if (!ok) failures.push(what); };
const browser = await playwright[BROWSER].launch();
console.log(`Browser: ${BROWSER}`);
const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
// Covers come from Open Library; not needed here.
await page.route(/covers\.openlibrary\.org/, (r) => r.abort());
const errors = [];
// WebKit reports a same-origin fetch cut off by the next page load as "due to access control checks".
// That's the test moving on, not a page fault (the page's own api() already catches it).
page.on('pageerror', (e) => { if (BROWSER === 'webkit' && /\/api\/[\w/-]+ due to access control checks/.test(e.message) && e.message.includes(`127.0.0.1:${PORT}`)) return; errors.push(`${page.url()}: ${e.message}`); });
page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errors.push(`${page.url()}: ${m.text()}`); });
page.on('dialog', (d) => d.accept());
const text = async (sel) => (await page.innerText(sel)).replace(/\s+/g, ' ');
const settle = () => page.waitForLoadState('networkidle');
const go = async (path) => { await page.goto(B + path); await settle(); };

async function signIn(email) {
  await go('sign-in/');
  await page.click('[data-use-code]');
  await page.fill('#email', email);
  await page.click('[data-step=email] button');
  await page.waitForFunction(() => /^\d{6}$/.test(document.querySelector('[data-sample-digits]')?.textContent || ''));
  const code = (await page.innerText('[data-sample-digits]')).trim();
  await page.fill('#code', code);
  await Promise.all([page.waitForURL(/\/(library|member)-card\/(index\.html)?$/), page.click('[data-step=code] button[type=submit]')]);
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
  await page.waitForSelector('[data-series]:not([hidden])');
  check('book page shows its place in the series', (await text('[data-series-title]')).includes('Book 1 in the Sample Maycomb series') && (await text('[data-series-next]')).includes('Sample Maycomb Two'));
  check('each copy can be ordered by itself', await page.isVisible('[data-holders] [data-copy]'));
  await page.click('[data-order]');
  check('ordering asks first', (await text('[data-msg]')).includes('Request To Kill a Mockingbird for 1 Book Credit'));
  await page.fill('#req-note', 'Sample note: thank you!');
  await page.click('[data-yes]');
  await page.waitForSelector('text=Requested.');
  await page.waitForFunction(() => document.querySelector('[data-g="credits"]').textContent === '4');
  check('strip refreshes after ordering', true);

  // C24: a book with no ISBN, then its condition note edited in place, and pausing the shelf.
  await go('bookshelf/');
  await page.waitForSelector('[data-shelf-hold-panel]:not([hidden])');
  await page.click('[data-no-isbn] summary');
  await page.fill('#ni-title', 'Sample Old Book');
  await page.fill('#ni-author', 'Sample Writer');
  await page.click('[data-no-isbn-form] button[type=submit]');
  await page.waitForSelector('[data-no-isbn-msg]:has-text("club number")');
  check('posts a book with no ISBN', (await text('[data-shelf]')).includes('Sample Old Book'));
  await page.click('[data-edit-note]');
  await page.fill('[data-note-form] input', 'Sample note: spine creased');
  await page.click('[data-note-form] button[type=submit]');
  await page.waitForSelector('text=Condition note saved.');
  check('edits a condition note', (await text('[data-shelf]')).includes('spine creased'));
  await page.click('[data-shelf-hold]');
  await page.waitForSelector('[data-shelf-hold-status]:has-text("paused")');
  await page.click('[data-shelf-hold]');
  await page.waitForSelector('[data-shelf-hold-status]:has-text("open for requests")');
  check('pauses and reopens the shelf', true);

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

  await db.query(`UPDATE requests SET sender_sees_at = now() - interval '1 minute'`); // requests reach the sender after an hour
  await signOut();
  await signIn('SampleSam'); // sign in by nickname (Liese's review)
  await go('member-card/');
  check('sender sees the requester’s note', (await text('[data-live-tosend]')).includes('Sample note: thank you!'));
  await page.click('button:has-text("I can mail it")');
  await page.waitForSelector('[data-show-address]');
  await page.click('[data-show-address]');
  await page.waitForSelector('text=1 Sample Lane', { timeout: 8000 }).catch(() => {});
  check('sender sees the address after opening it', (await text('[data-live-tosend]')).includes('1 Sample Lane'));
  await page.click('[data-to="mailed"]');
  await page.waitForSelector('text=has been told it’s on the way');
  check('mailed book stays on the sender’s card', (await text('[data-live-tosend]')).includes('Waiting for SampleRosa'));

  await go('messages/?to=SampleRosa');
  await page.fill('#m-subject', 'Sample: on its way');
  await page.fill('#m-body', 'Sample hello');
  await page.click('[data-compose] button[type=submit]');
  await page.waitForSelector('text=Sent. Thank you.');
  check('message sends by nickname', true);

  // Kiosk, Printable Postage, gift certificates and email choices (test mode stand-ins).
  await db.query(`INSERT INTO ledger_entries (member_id, kind, amount, reason) VALUES ($1, 'money_cents', 5000, 'opening_balance')`, [sam]);
  await go('kiosk/');
  await page.waitForSelector('[data-mine]:not([hidden])');
  await page.click('[data-buy=credits]');
  check('Kiosk shows the total with the fee', (await text('[data-confirm-text]')).includes('$15.05'));
  await Promise.all([page.waitForURL(/test-checkout/), page.click('[data-pay=card]')]);
  await settle();
  await page.waitForSelector('[data-actions]:not([hidden])');
  await Promise.all([page.waitForURL(/kiosk\/(index\.html)?\?paid=/), page.click('[data-actions] [data-pay]')]);
  await page.waitForSelector('text=Paid in full');
  check('Kiosk test card buys Book Credits with a receipt', (await text('[data-receipts]')).includes('3 Book Credits'));

  const [w2] = await db.query(`INSERT INTO works (title, author) VALUES ('Sample Postage Book', 'Sample Author') RETURNING id`);
  await db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ('9790000009996', $1, 'paperback')`, [w2.id]);
  const { requestId: pr } = await requestCopy(db, rosa, await h.post(sam, '9790000009996'));
  await moveRequestTo(db, sam, pr, 'accepted');
  await go(`postage/?request=${pr}`);
  await page.waitForSelector('[data-weigh]:not([hidden])');
  await page.fill('#oz', '10');
  await page.click('[data-quote] button');
  await page.waitForSelector('[data-rates]:not([hidden])');
  await page.click('[data-buy]');
  await page.waitForSelector('text=Your label is ready');
  await page.click('[data-scan]');
  await page.waitForSelector('text=Scanned (pretend)');
  check('Printable Postage buys a test label and the scan marks it mailed', (await db.query(`SELECT status FROM requests WHERE id = $1`, [pr]))[0].status === 'mailed');

  await go('gift/');
  await page.selectOption('#kind', 'credits_5');
  await page.fill('#toEmail', 'sample-friend@example.test');
  await page.fill('#fromName', 'Sample Sam');
  await page.click('[data-give] [data-pay=money]');
  await page.waitForSelector('text=The gift certificate is on its way');
  const [gm] = await db.query(`SELECT data FROM email_outbox WHERE template = 'gift_certificate'`);
  await page.fill('#code', (typeof gm.data === 'string' ? JSON.parse(gm.data) : gm.data).code);
  await page.click('[data-redeem] button');
  await page.waitForSelector('text=on your Member Card');
  check('gift certificate is bought and redeemed', true);

  await go('email/');
  await page.waitForSelector('[data-choices-box]:not([hidden])');
  await page.check('#c-digest_email'); // the Daily Digest starts off
  await page.click('[data-choices] button');
  await page.waitForSelector('text=Saved.');
  check('email choices save', (await db.query(`SELECT digest_email FROM members WHERE id = $1`, [sam]))[0].digest_email === true);

  await go('staff-money/');
  await page.waitForSelector('[data-staff]:not([hidden])');
  check('Staff Desk lists Kiosk payments and the email outbox', (await text('[data-payments]')).includes('3 Book Credits') && (await text('[data-outbox]')).includes('receipt'));

  await signOut();
  await signIn('sample-reader@example.test');
  await page.waitForSelector('[data-g-wrap="unread"]:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('strip shows the new message', (await text('[data-glance]')).includes('1 new message'));
  await go('member-card/');
  await page.click('[data-arrived-step]');
  check('marking received asks how it arrived and offers a thank-you', await page.isVisible('[data-arrived-form] textarea[id^="ty-"]') && await page.isVisible('[data-arrived-form] input[id^="gj-"]'));
  await page.check('input[id^="bad-"]');
  await page.check('input[value=odor]');
  await page.check('[data-arrived-form] input[id^="gj-"]');
  await page.click('[data-receive]');
  await page.waitForSelector('text=Thank you for telling us');
  check('problem report sends with the great-job mark', (await text('[data-live-msg]')).includes('did a great job'));

  await signOut();
  await signIn('sample-sender@example.test');
  await go('staff/');
  await page.waitForSelector('text=Problem report');
  await page.fill('[data-treply]', 'Sample: sorry about that.');
  await page.click('[data-ticket][data-status=answered]');
  await settle();
  await page.waitForSelector('[data-reports] table');
  check('Staff Desk shows the reports and the Box-O-Books desk', (await text('[data-reports]')).includes('What the club holds') && (await text('[data-box-desk]')).includes('Possible matches'));
  await go('volunteer/');
  await page.waitForSelector('[data-desk]:not([hidden])');
  await page.fill('#bd-q', 'a');
  await page.fill('#bd-q', (await db.query(`SELECT title FROM works ORDER BY id LIMIT 1`))[0].title);
  await page.click('[data-find] button');
  await page.waitForSelector('[data-book]');
  check('Volunteer Desk finds a book to fix', (await page.$$('[data-book] [data-edition]')).length > 0);
  await signOut();
  await signIn('sample-reader@example.test');
  await go('help/');
  await page.waitForSelector('[data-mine]:not([hidden])');
  await page.click('label[for="tr-two-copies"]');
  check('troubleshooter answers the chosen problem', await page.isVisible('[data-trouble-answer="two-copies"]') && !(await page.isVisible('[data-trouble-answer="never-arrived"]')));
  check('member reads the staff reply on Help', (await text('[data-mine]')).includes('Sample: sorry about that.'));

  await go('history/');
  await page.waitForSelector('[data-member-area]:not([hidden])');
  check('history lists the request', (await text('[data-ledger]')).includes('Requested a book'));

  // More feeling: the Wish Granted page for a finished swap, a thank-you note, a Club Story, Year in Books.
  const [rq] = await db.query(`SELECT id FROM requests WHERE requester_id = $1 AND status IN ('received', 'received_with_problem') ORDER BY id DESC LIMIT 1`, [rosa]);
  await go(`wish-granted/?request=${rq.id}`);
  await page.waitForSelector('[data-thanks-form]');
  check('the Wish Granted page says who sent it and from which state', (await text('[data-g-from]')).includes('SampleSam') && (await text('[data-g-from]')).includes('Georgia'));
  await page.fill(`#tn-${rq.id}`, 'Sample: thank you for mailing it!');
  await page.click('[data-thanks-form] button');
  await page.waitForSelector('text=Your note is on its way');
  check('leaves a thank-you note for the sender', (await db.query(`SELECT count(*)::int AS n FROM thank_notes WHERE to_id = $1`, [sam]))[0].n === 1);
  await go('');
  await page.click('[data-story-box] summary');
  await page.fill('#st-body', 'Sample: the club found me a book I had looked for since I was a girl.');
  await page.fill('#st-by', 'SampleRosa, Georgia');
  await page.click('[data-story-form] button');
  await page.waitForSelector('text=The team will read it soon');
  check('sends a Club Story to the team', true);
  await go('year-in-books/');
  await page.waitForSelector('[data-y-body]:not([hidden])');
  check('Your Year in Books counts the year’s swaps', (await text('[data-y-big]')).includes('books came to you'));

  // Stamps, Helpful and Thank you, the Honor Roll and spotlights (Rosa's swap is finished now).
  await go('book/to-kill-a-mockingbird/');
  await page.waitForSelector('[data-helpful]');
  await page.click('[data-helpful]');
  await page.waitForSelector('[data-helpful][aria-pressed="true"]');
  check('marks a review helpful', (await text('[data-review-list]')).includes('1 member found this helpful'));
  await go(`community/?topic=${topicRow.id}`);
  await page.waitForSelector('[data-watch]');
  await page.click('[data-watch]');
  await page.waitForSelector('[data-watch][aria-pressed="true"]');
  check('watches a topic', true);
  await page.waitForSelector('[data-thank]');
  await page.click('[data-thank]');
  await page.waitForSelector('[data-thank][aria-pressed="true"]');
  check('thanks a forum post', (await text('[data-forum-body]')).includes('1 member says thank you'));
  await page.click('[data-react^="post:"][data-react$=":love"]');
  await page.waitForSelector('[data-react$=":love"][aria-pressed="true"]');
  check('reacts to a post with an emoji', (await page.innerText('[data-react$=":love"] [data-n]')).trim() === '1');
  await page.click('.smilie-picker summary');
  await page.click('[data-smilie="wave"]');
  check('the smilie picker adds a code', (await page.inputValue('#rbody')).includes(':wave:'));
  await page.fill('#rbody', 'Sample reply with a smilie :wave: and a photo.');
  await page.setInputFiles('#rphotos', { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await page.fill('#rphotos-alt', 'Sample: a tiny test picture');
  await page.click('[data-reply-live] button.btn-primary');
  await page.waitForSelector('text=will show once the team has had a look');
  check('reply shows the smilie and the waiting photo', (await page.$$('img.smilie')).length > 0 && (await page.$$('.post-photos img')).length === 1);
  // C26: Sam's member page (Sam chose to show it), adding Sam as a friend, and the Community panels.
  await db.query(`UPDATE members SET profile_public = true WHERE id = $1`, [sam]);
  await go('member/?n=SampleSam');
  await page.waitForSelector('[data-public]:not([hidden])');
  check('member page shows the shelf', (await text('[data-shelf]')).length > 0 && (await text('[data-meta]')).includes('Member since'));
  await page.click('[data-friend]');
  await page.waitForSelector('[data-friend][aria-pressed="true"]');
  await go('community/');
  await page.waitForSelector('[data-my-community]:not([hidden])');
  check('Community lists friends and watched topics', (await text('[data-friends]')).includes('SampleSam') && (await text('[data-watched]')).includes('Sample: what are you reading?'));
  await go('stamps/');
  await page.waitForFunction(() => document.querySelector('[data-passport] .passport-cover')?.textContent.includes('SampleRosa'));
  check('Stamps page shows the member’s own Book Passport', (await page.$$('[data-passport] .pstamp:not(.pstamp-empty)')).length > 0 && (await text('[data-stamp-id="received_1"]')).includes('Earned'));
  await go('member-card/');
  await page.waitForFunction(() => document.querySelectorAll('[data-stamps] li').length > 0);
  check('Member Card shows Stamps', (await text('[data-stamps]')).toLowerCase().includes('first book received'));
  await go('honor-roll/');
  await page.waitForFunction(() => document.querySelector('[data-list="mailed"]').textContent.includes('SampleSam'));
  check('Honor Roll lists the members who chose it', !(await text('[data-lists]')).includes('SampleRosa'));
  await go('');
  await page.waitForFunction(() => document.querySelector('[data-spotlights]').textContent.includes('Member of the Week'));
  check('home shows this week at the club', (await text('[data-spotlights]')).includes('SampleSam'));

  // Sam reads Rosa's note on his Member Card, and shows her story on Home from the Staff Desk.
  await signOut();
  await signIn('sample-sender@example.test');
  await go('member-card/');
  await page.waitForSelector('[data-thanks] .thanks-note');
  check('the sender sees the thank-you note on their Member Card', (await text('[data-thanks]')).includes('Sample: thank you for mailing it!'));
  await go('staff/');
  await page.waitForSelector('[data-story="1"][data-status="shown"]');
  await page.click('[data-story="1"][data-status="shown"]');
  await page.waitForSelector('text=Shown on Home and logged.');
  await page.fill('#pf-name', 'Sample Ruth');
  await page.fill('#pf-role', 'Member Help');
  await page.fill('#pf-blurb', 'Sample: answers your Help questions most weekdays.');
  await page.click('[data-profile-form] button.btn-primary');
  await page.waitForSelector('text=Profile saved and logged.');
  await go('');
  await page.waitForFunction(() => document.querySelector('[data-stories]').textContent.includes('SampleRosa, Georgia'));
  check('Home shows the chosen Club Story', true);
  await go('help/');
  await page.waitForFunction(() => document.querySelector('[data-staff]').textContent.includes('Sample Ruth'));
  check('Help shows Meet the Staff', true);
  await signOut();
  await signIn('sample-reader@example.test');

  // Club life (Dec 16): the club map, page tips, the Guestbook, Book Clubs and the Home figures.
  await go('member-card/');
  await page.waitForFunction(() => document.querySelector('[data-card-map] .map-tally'));
  check('Member Card shows the club map', (await text('[data-card-map]')).includes('of 50 states'));
  await go('swap-map/');
  await page.waitForFunction(() => document.querySelector('[data-live-list]')?.textContent.length > 0);
  check('the Live Swap Map loads', !!(await page.$('[data-live-map] svg.pin-map')));
  // The few sample members are far under the floor of 25, so the live panel must say there's not enough yet.
  await page.waitForFunction(() => document.querySelector('[aria-labelledby=regions-h]')?.dataset.regLoaded, null, { timeout: 8000 });
  check('the swap map page loads active members by region', (await page.getAttribute('[aria-labelledby=regions-h]', 'data-reg-loaded')) === 'yes'
    && (await text('[data-reg-lead]')).includes('Not enough members') && (await text('[data-reg-rows]')).includes('New England')
    && (await page.$$('[data-reg-rows] td')).length === 11 && !/\b(male|female|age)\b/i.test(await text('[data-reg-rows]')));
  await go('find/');
  const tip = await page.$('[data-tip]:not([hidden])');
  if (tip) { await page.click('[data-tip-close]'); await go('find/'); }
  check('a page tip closes and stays closed', !(await page.$('[data-tip]:not([hidden])')));
  await go('community/');
  await page.waitForSelector('[data-gb-form]:not([hidden])');
  await page.fill('#gb-body', 'Sample: hello from the porch.');
  await page.click('[data-gb-form] button');
  await page.waitForFunction(() => document.querySelector('[data-guestbook]').textContent.includes('Sample: hello from the porch.'));
  check('a member signs the Guestbook', true);
  await go('book-clubs/');
  await page.waitForSelector('[data-join="club-mysteries"]');
  await page.click('[data-join="club-mysteries"]');
  await page.waitForSelector('[data-join="club-mysteries"][data-on="false"]');
  check('a member joins a Book Club', true);
  await go('');
  await page.waitForSelector('[data-odo-line]:not([hidden])');
  check('Home shows the community figures and the counter', (await text('[data-power]')).includes('$82M'));

  await go('nope/deeper/');
  check('404 page works at any depth', (await page.getAttribute('nav a', 'href')).startsWith('/'));

  check('no page errors', errors.length === 0, errors.join(' | '));
  // WCAG 1.4.10 reflow: everything fits 320px wide (a phone, or 400% zoom) without sideways scrolling.
  await page.setViewportSize({ width: 320, height: 800 });
  const wide = [];
  for (const path of ['', 'find/', 'member-card/', 'wish-list/', 'account/', 'messages/', 'community/', 'help/', 'staff/', 'history/', 'giving/', 'kiosk/', 'gift/', 'postage/', 'email/', 'staff-money/', 'book/to-kill-a-mockingbird/', 'stamps/', 'honor-roll/', 'first-week/', 'welcome-back/', 'bookshelf/', 'top-100/', 'member/?n=SampleSam', 'our-story/', 'year-in-books/', 'album/', 'videos/', 'creators/', 'book-clubs/', 'gatherings/', 'swap-map/', 'swap-photos/?request=1', `wish-granted/?request=${rq.id}`]) {
    await go(path);
    if ((await page.evaluate(() => document.documentElement.scrollWidth)) > 320) {
      const who = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > 321 && e.offsetParent)
        .slice(-1).map((e) => `<${e.tagName.toLowerCase()} ${e.id ? '#' + e.id : ''}${e.className ? '.' + e.className : ''}>`)[0] || '');
      wide.push(`${path || '/'} ${who}`);
    }
  }
  check('nothing wider than 320px (phones, 400% zoom)', wide.length === 0, wide.join(', '));
  // Same at the largest text size (A++), where long select options and fixed-width inputs used to stick out.
  await page.evaluate(() => localStorage.setItem('pbs-text-size', 'larger'));
  const wideBig = [];
  for (const path of ['account/', 'giving/', 'messages/', 'find/', 'member-card/', 'wish-list/', 'help/', 'staff/']) {
    await go(path);
    if ((await page.evaluate(() => document.documentElement.scrollWidth)) > 320) wideBig.push(path);
  }
  check('nothing wider than 320px at the largest text size', wideBig.length === 0, wideBig.join(', '));
  await page.evaluate(() => localStorage.removeItem('pbs-text-size'));
  check('the real site keeps no sample state', await page.evaluate(() => localStorage.getItem('pbs-test-state-v1') === null));
  await page.setViewportSize({ width: 375, height: 800 });

  await go('find/');
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => document.activeElement.textContent.trim());
  await page.keyboard.press('Enter');
  check('keyboard: first Tab is the skip link and it works', first === 'Skip to the main content' && page.url().endsWith('#main'), first);

  // Accessibility (WCAG 2.1 A and AA rules that a machine can check) on every page, signed in.
  const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const pages = [];
  const walk = (dir, rel) => { for (const f of readdirSync(dir)) { const full = join(dir, f); if (statSync(full).isDirectory()) { if (!['assets', 'brand'].includes(f)) walk(full, `${rel}${f}/`); } else if (f === 'index.html') pages.push(rel); } };
  walk(dist, '');
  const axeProblems = [];
  const runAxe = async (path) => {
    await go(path);
    await page.addScriptTag({ content: axeSource });
    const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
      .map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`));
    for (const f of found) axeProblems.push(`/${path} ${f}`);
  };
  for (const path of pages) await runAxe(path);
  await signOut();
  for (const path of ['', 'find/', 'sign-in/', 'book/to-kill-a-mockingbird/', 'community/', 'help/']) await runAxe(path);
  check(`accessibility rules pass on ${pages.length} pages`, axeProblems.length === 0, '\n  ' + axeProblems.join('\n  '));

  // To-do list items: Wish List sort, TBR red W, bulk actions, shelf paging, back to My History, wrap link.
  {
    await go('index.html');
    if (await page.isVisible('text=Sign out')) await signOut();
    const isbn13 = (n) => { const d = `978${String(n).padStart(9, '0')}`; const sum = [...d].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0); return d + ((10 - (sum % 10)) % 10); };
    const mk = async (title, author, genre, n) => {
      const [x] = await db.query(`INSERT INTO works (title, author, genre) VALUES ($1, $2, $3) RETURNING id`, [title, author, genre]);
      await db.query(`INSERT INTO editions (isbn, work_id, format) VALUES ($1, $2, 'paperback')`, [isbn13(n), x.id]);
      return { id: x.id, isbn: isbn13(n) };
    };
    const zed = await mk('Sample Zed', 'Sample Anders', 'Mystery', 700001);
    const amy = await mk('Sample Amy', 'Sample Zane', 'Romance', 700002);
    await db.query(`INSERT INTO wishes (member_id, work_id, added_at) VALUES ($1, $2, now() - interval '3 days'), ($1, $3, now() - interval '2 days')`, [rosa, zed.id, amy.id]);
    const plain = await mk('Sample Plain Book', 'Sample Pat', 'Fiction', 700003);
    await db.query(`INSERT INTO member_lists (member_id, work_id, list, added_at) VALUES ($1, $2, 'tbr', now()), ($1, $3, 'tbr', now() - interval '1 day')`, [rosa, plain.id, amy.id]);
    for (let i = 0; i < 27; i++) { const b = await mk(`Sample Shelf ${String(i).padStart(2, '0')}`, 'Sample Shelver', i % 2 ? 'Mystery' : 'Romance', 710000 + i); await h.post(sam, b.isbn); }
    const mailedBook = await mk('Sample Mailed To Rosa', 'Sample Mailer', 'Fiction', 720001);
    const { requestId: mr } = await requestCopy(db, rosa, await h.post(sam, mailedBook.isbn));
    await moveRequestTo(db, sam, mr, 'accepted');
    await moveRequestTo(db, sam, mr, 'mailed');
    await signIn('sample-reader@example.test');
    await go('wish-list/');
    await page.selectOption('[data-wish-sort]', 'author');
    check('wish list sorts by author', (await page.locator('[data-table] tbody tr em').first().innerText()).includes('Zed'));
    await page.selectOption('[data-wish-sort]', 'title');
    check('wish list sorts by title', (await page.locator('[data-table] tbody tr em').first().innerText()).includes('Amy'));
    await go('my-lists/');
    check('TBR lists the wished book first with a W', (await page.locator('[data-list=tbr] li').first().innerText()).includes('Sample Amy') && await page.isVisible('[data-list=tbr] .wmark'));
    check('bulk buttons start disabled', await page.isDisabled('[data-bulk=remove][data-for=tbr]'));
    await page.click('[data-all=tbr]');
    await page.click('[data-bulk=remove][data-for=tbr]');
    check('bulk remove asks first', (await text('[data-msg]')).includes('Press the button again'));
    await page.click('[data-bulk=remove][data-for=tbr]');
    await page.waitForSelector('[data-list=tbr] li:has-text("Your pile is clear")');
    check('bulk remove emptied the TBR Pile', true);
    await go('member/?n=SampleSam');
    await page.waitForSelector('[data-shelf] li');
    check('a long shelf shows 25 a page', (await page.locator('[data-shelf] li').count()) === 25 && await page.isVisible('[data-shelf-pager]'));
    await page.click('[data-pg="1"]');
    check('Next shows the rest', (await page.locator('[data-shelf] li').count()) >= 2 && await page.isDisabled('[data-pg="1"]'));
    await page.selectOption('#shelf-sort', 'genre');
    check('shelf sorts by genre', (await page.locator('[data-shelf] li').first().innerText()).includes('Mystery'));
    await go('help/#wrap');
    check('help/#wrap opens the wrapping answer', await page.evaluate(() => document.getElementById('wrap')?.open === true));
    await go('history/');
    await page.waitForSelector('[data-ontheway-list] li');
    await Promise.all([page.waitForURL(/member-card\/.*back=history/), page.click('[data-ontheway-list] a')]);
    await settle();
    await page.click(`[data-arrived-step="${mr}"]`);
    await page.click(`[data-receive="${mr}"]`);
    await page.waitForURL(/\/(history|wish-granted)\//);
    check('Mark received from My History returns to My History', /\/history\//.test(page.url()));
    await go('tell-a-friend/');
    await page.fill('#f-email', 'sample-friend@example.test');
    await page.click('[data-friend-form] button');
    await page.waitForSelector('[data-msg]:has-text("Sent")');
    check('Tell a Friend sends an invitation', true);
    await go('find/?notgenre=Mystery&genre=&q=sample');
    await page.waitForSelector('[data-results] li');
    check('Find can leave out a genre', !(await page.innerText('[data-results]')).includes('Sample Zed'));
    await signOut();
  }
  // A member who came over without a nickname chooses one right after signing in (Liese's review).
  const nonick = await h.member('nonick');
  await db.query(`UPDATE members SET email = 'sample-nonick@example.test', nickname = NULL WHERE id = $1`, [nonick]);
  await go('sign-in/');
  await page.click('[data-use-code]');
  await page.fill('#email', 'sample-nonick@example.test');
  await page.click('[data-step=email] button');
  await page.waitForFunction(() => /^\d{6}$/.test(document.querySelector('[data-sample-digits]')?.textContent || ''));
  check('Sample sign-in says the code is on the page', (await text('[data-sample-code]')).includes('Sample sign-in: your code appears below'));
  await page.fill('#code', (await page.innerText('[data-sample-digits]')).trim());
  await Promise.all([page.waitForURL(/\/choose-nickname\//), page.click('[data-step=code] button[type=submit]')]);
  await settle();
  await page.fill('#nick', 'SampleRosa');
  await page.click('[data-nick-form] button');
  await page.waitForSelector('[data-msg]:has-text("Another member")');
  check('a taken nickname is refused', true);
  await page.fill('#nick', 'SampleNewcomer');
  await Promise.all([page.waitForURL(/\/(library|member)-card\//), page.click('[data-nick-form] button')]);
  await settle();
  check('header shows the new nickname', (await text('[data-account]')).includes('SampleNewcomer'));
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
