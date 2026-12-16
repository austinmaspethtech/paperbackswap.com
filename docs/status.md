# Status

Updated 2026-12-16. Branch with the work: `rebuild-test-site` (not merged to `main`). Preview: https://claude.ai/artifact/P1j3EG6rkzrwpf9vLJWsXt (private to Austin).

## Built
- Front end, in Astro, following design.md and the Librarian voice: Home, Find Books, 20 book pages, My Wish List, Wish Granted, My Library Card, My Bookshelf, Kiosk, Community, Help, Your First Week, Import (design only), not-found page.
- Club rules in `src/lib/rules.js`: prices, limits, deadlines, Free Swaps, wish-list order, ISBN checks, search.
- Credit and money ledger in `src/lib/ledger.js`: request lifecycle, holds, payouts, returns, deadlines, migration reconciliation.
- Postgres schema: `db/migrations/001_core.sql` (not yet run against a real database).
- Member-feedback fixes: at-a-glance strip, text-size control, titles never cut off.
- Database tooling: `npm run migrate` (`scripts/migrate.mjs`), a database test (`tests/db.test.js`, skipped without `DATABASE_URL`), and GitHub Actions CI (`.github/workflows/ci.yml`) that runs tests and checks on every push and migrates Neon once the secret exists.
- Cloudflare: `wrangler.jsonc` serves `dist/` as static assets (Workers), with a noindex header in `public/_headers`. Austin is connecting the repo in the Cloudflare dashboard.
- Checks: 37 unit tests (`npm test`); `npm run check` builds 32 pages and checks noindex, robots.txt, links, alt text, labels, one h1 per page color contrast, and no cut-off titles.
- Sample data only. The browser keeps the sample member's clicks; nothing is saved on a server.

## Next
1. Sign-in, requests and wish-list offers on the server, against a real Postgres database.
2. Payments (Stripe), postage (EasyPost) and email (Postmark) wired through the adapters, in test mode.
3. Import scripts for Len's export, with balance reconciliation.
4. Decide on the remaining member-feedback proposals in `docs/features/`.
5. Real book covers and the full catalog.

## Blocked
- **Accounts:** Austin is creating Cloudflare and Neon now; then he adds the `DATABASE_URL` GitHub secret. Neon is on Austin's personal account for now. Stripe, EasyPost and Postmark later, under the PBS email.
- **Database export** of members, books, balances and history. Waiting on Len, through Austin.
- **Club rules** still open (Liese and Richard): Directed Delivery tier, when Limited's 30 requests reset, Instant Credit rules, Swap Fee refunds, Book Journal contents, the founding year. Full list: `docs/questions.md`.
- Before launch: move Neon from Austin's personal account to a PBS company account.
- No browser-based checks yet (an axe accessibility scan and click-through tests); the build machine has no browser.
