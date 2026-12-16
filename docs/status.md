# Status

Updated 2026-12-16. Branch with the work: `rebuild-test-site` (not merged to `main`). Live test address (Cloudflare, noindex, sample data only): https://paperbackswap-com.paperbackswap.workers.dev. Builds deploy automatically from `rebuild-test-site`. Preview artifact: https://claude.ai/artifact/P1j3EG6rkzrwpf9vLJWsXt (private to Austin).

## Built
- Front end, in Astro, following design.md and the Librarian voice: Home, Find Books, 20 book pages, My Wish List, Wish Granted, My Library Card, My Bookshelf, Kiosk, Community, Help, Your First Week, Import (design only), not-found page.
- Club rules in `src/lib/rules.js`: prices, limits, deadlines, Free Swaps, wish-list order, ISBN checks, search.
- Credit and money ledger in `src/lib/ledger.js`: request lifecycle, holds, payouts, returns, deadlines, migration reconciliation.
- Postgres schema: `db/migrations/001_core.sql` (not yet run against a real database).
- Member-feedback fixes: at-a-glance strip, text-size control, titles never cut off.
- Database tooling: `npm run migrate` (`scripts/migrate.mjs`), a database test (`tests/db.test.js`, skipped without `DATABASE_URL`), and GitHub Actions CI (`.github/workflows/ci.yml`) that runs tests and checks on every push and migrates Neon once the secret exists.
- Cloudflare: `wrangler.jsonc` serves `dist/` as static assets (Workers), with a noindex header in `public/_headers`. Austin is connecting the repo in the Cloudflare dashboard.
- Server (in `src/server/`, run by `worker/index.js` on Cloudflare): sign-in with an emailed 6-digit code and 30-day cookie sessions; requests (order, accept, decline, mailed, received, cancel) with ledger entries; Wish List place in line and 48-hour offers, Not Now, Decline and auto-request; a 15-minute sweep that expires requests and offers and marks lost books. Email goes to an `email_outbox` table (test mode). Migration `002_signin_offers.sql`. No pages use it yet.
- Real book details: `GET /api/books/{isbn}` looks up covers and descriptions (Open Library, then Google Books; ISBNdb slot) and saves them in `book_metadata` (migration 003). Book covers on the site now load from Open Library by ISBN. A `reviews` table and `work_ratings` view wait for the imported reviews.
- Pages on the live site: a Sign In page (emailed code); the top band shows who's signed in with Sign out; the at-a-glance strip shows real numbers; book pages order and add to the Wish List for real when signed in. Other pages still use the sample data. Sample members (Rosa, Lee, Sam, Shelby, all @example.test) and the 20 sample books are loaded into the test database by `scripts/seed-sample.mjs` in CI.
- Checks: 62 tests (`npm test`), 25 of them run the server against an in-memory Postgres (PGlite); `npm run check` builds 33 pages and checks noindex, robots.txt, links, alt text, labels, one h1 per page, color contrast, and no cut-off titles.
- Sample data only. The browser keeps the sample member's clicks; nothing is saved on a server.

## Next
1. Connect the rest of the pages to the server: My Wish List (offers: accept, Not Now, decline), My Library Card (requests to answer, mail and mark received), My Bookshelf (posting).
2. Payments (Stripe), postage (EasyPost) and email (Postmark) wired through the adapters, in test mode.
3. Import scripts for Len's export, with balance reconciliation.
4. Decide on the remaining member-feedback proposals in `docs/features/`.
5. The full catalog from the export, a back-fill of covers and descriptions, and covers copied to Cloudflare R2. Optional: a `GOOGLE_BOOKS_KEY` Cloudflare secret (free) so Google's shared daily limit doesn't block lookups.

## Blocked
- **Accounts:** Austin is creating Cloudflare and Neon now; then he adds the `DATABASE_URL` GitHub secret. Neon is on Austin's personal account for now. Stripe, EasyPost and Postmark later, under the PBS email.
- **Database export** of members, books, balances and history. Waiting on Len, through Austin.
- **Club rules** still open (Liese and Richard): Directed Delivery tier, when Limited's 30 requests reset, Instant Credit rules, Swap Fee refunds, Book Journal contents, the founding year. Full list: `docs/questions.md`.
- Before importing Len's export: remove the "Load sample data" CI step and delete the sample rows.
- Before launch: move Neon from Austin's personal account to a PBS company account.
- No browser-based checks yet (an axe accessibility scan and click-through tests); the build machine has no browser.
