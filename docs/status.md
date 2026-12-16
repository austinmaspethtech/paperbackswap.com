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
- Checks: 51 tests (`npm test`), 14 of them run the server against an in-memory Postgres (PGlite); `npm run check` builds 32 pages and checks noindex, robots.txt, links, alt text, labels, one h1 per page color contrast, and no cut-off titles.
- Sample data only. The browser keeps the sample member's clicks; nothing is saved on a server.

## Next
1. Connect the pages to the server: Sign In page, Wish List, book page ordering, My Library Card. Austin adds `DATABASE_URL` as a Cloudflare secret too.
2. Payments (Stripe), postage (EasyPost) and email (Postmark) wired through the adapters, in test mode.
3. Import scripts for Len's export, with balance reconciliation.
4. Decide on the remaining member-feedback proposals in `docs/features/`.
5. Real book covers and the full catalog.

## Blocked
- **Accounts:** Austin is creating Cloudflare and Neon now; then he adds the `DATABASE_URL` GitHub secret. Neon is on Austin's personal account for now. Stripe, EasyPost and Postmark later, under the PBS email.
- **Database export** of members, books, balances and history. Waiting on Len, through Austin.
- **Club rules** still open (Liese and Richard): Directed Delivery tier, when Limited's 30 requests reset, Instant Credit rules, Swap Fee refunds, Book Journal contents, the founding year. Full list: `docs/questions.md`.
- **Server on Cloudflare:** needs `DATABASE_URL` added as a Cloudflare secret (Worker → Settings → Variables and Secrets). Until then `/api/*` answers "not set up". The GitHub secret works: CI applied both migrations to Neon.
- Before launch: move Neon from Austin's personal account to a PBS company account.
- No browser-based checks yet (an axe accessibility scan and click-through tests); the build machine has no browser.
