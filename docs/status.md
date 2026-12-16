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
- Pages on the live site, when signed in: Sign In (emailed code); signed-in band with Sign out; real at-a-glance numbers; book pages order and wish for real; My Library Card answers, mails (with the address shown only after saying yes), marks received or received with a problem, and cancels; My Wish List shows place in line and 48-hour offers (Yes / Not now / No thanks), auto-request, hold and remove; My Bookshelf posts by ISBN (unknown ISBNs are looked up and added) and takes books down; Community has real forums (A la Carte read only); Help has Ask the team; the Staff Desk (`/staff/`) has club numbers, member search and record, balance adjustments, account status, settling requests, questions, forum moderation and the staff log. Signed out, or in the preview, pages show the sample data. Sample members (Rosa, Lee, Sam, Shelby, Al, and Stella who is staff; all @example.test, with made-up Sample Lane addresses) and the 20 sample books are loaded into the test database by `scripts/seed-sample.mjs` in CI.
- Search (Dec 16 fix, after Austin found "to kill a mocking bird" found nothing): Find Books searches as you type, on the server (`/api/search`, trigram indexes from migration 005). It accepts part of a title, words in any order, odd spacing, small typos, authors and ISBNs. Books outside the sample pages open at `/book/?isbn=`. The preview uses the same forgiving rules on the sample catalog.
- Club Wish List (`/club-wish-list/`, wish for any ISBN), Box-O-Books (`/box-o-books/`), My Book Journal (`/book-journal/`) and PBS Market (`/market/`), with Staff Desk tools to give a yearly service, stock the Market, and ship or refund orders. Payment for the $8 services waits for the Kiosk; sample members have them already.
- Old paperbackswap.com links redirect to the new pages (`src/server/redirects.js`, best guess until the old URL list arrives).
- Import: `scripts/import-legacy.mjs` and `docs/import.md` are ready for Daniel's CSV export, with a rehearsal mode and a balance reconciliation.
- Checks: 90 tests (`npm test`), 53 of them run the server against an in-memory Postgres (PGlite); `npm run check` builds 39 pages and checks noindex, robots.txt, links, alt text, labels, one h1 per page, color contrast, and no cut-off titles.
- Sample data only. The browser keeps the sample member's clicks; nothing is saved on a server.

## Tester feedback
- 2026-12-16, Liese (first look, via Austin): likes the clear, separated layout and the readability, and especially the at-a-glance summary (books to mail, books on the way). No changes asked for yet. More to come after she clicks around.

## Next
1. Liese tests the live site with `docs/tester-guide.md` (also shared as a Claude Doc); fix what she finds. Then: member addresses and profile editing, Kiosk payments (Stripe test mode), printable postage (EasyPost test mode), real email (Postmark).
2. Payments (Stripe), postage (EasyPost) and email (Postmark) wired through the adapters, in test mode.
3. Import scripts for Len's export, with balance reconciliation.
4. Decide on the remaining member-feedback proposals in `docs/features/`.
5. The full catalog from the export, a back-fill of covers and descriptions, and covers copied to Cloudflare R2. Optional: a `GOOGLE_BOOKS_KEY` Cloudflare secret (free) so Google's shared daily limit doesn't block lookups.

## Blocked
- **Accounts:** Austin is creating Cloudflare and Neon now; then he adds the `DATABASE_URL` GitHub secret. Neon is on Austin's personal account for now. Stripe, EasyPost and Postmark later, under the PBS email.
- **Database export** of members, books, balances, reviews and history. Daniel is pulling it (Len has left).
- **Club rules** still open (Liese and Richard): Directed Delivery tier, when Limited's 30 requests reset, Instant Credit rules, Swap Fee refunds, Book Journal contents, the founding year. Full list: `docs/questions.md`.
- Before importing Len's export: remove the "Load sample data" CI step and delete the sample rows.
- Before launch: move Neon from Austin's personal account to a PBS company account.
- No browser-based checks yet (an axe accessibility scan and click-through tests); the build machine has no browser.
