# Status

Updated 2026-12-16. Branch with the work: `rebuild-test-site` (not merged to `main`). Preview: https://claude.ai/artifact/P1j3EG6rkzrwpf9vLJWsXt (private to Austin).

## Built
- Front end, in Astro, following design.md and the Librarian voice: Home, Find Books, 20 book pages, My Wish List, Wish Granted, My Library Card, My Bookshelf, Kiosk, Community, Help, Your First Week, Import (design only), not-found page.
- Club rules in `src/lib/rules.js`: prices, limits, deadlines, Free Swaps, wish-list order, ISBN checks, search.
- Credit and money ledger in `src/lib/ledger.js`: request lifecycle, holds, payouts, returns, deadlines, migration reconciliation.
- Postgres schema: `db/migrations/001_core.sql` (not yet run against a real database).
- Checks: 37 unit tests (`npm test`); `npm run check` builds 32 pages and checks noindex, robots.txt, links, alt text, labels, one h1 per page and color contrast.
- Sample data only. The browser keeps the sample member's clicks; nothing is saved on a server.

## Next
1. Sign-in, requests and wish-list offers on the server, against a real Postgres database.
2. Payments (Stripe), postage (EasyPost) and email (Postmark) wired through the adapters, in test mode.
3. Import scripts for Len's export, with balance reconciliation.
4. Decide which member-feedback proposals in `docs/features/` to adopt (at-a-glance strip, text-size control, and others).
5. Real book covers and the full catalog.

## Blocked
- **Accounts:** Cloudflare, Neon, Stripe, EasyPost and Postmark under the PBS email. Waiting on Austin.
- **Database export** of members, books, balances and history. Waiting on Len, through Austin.
- **Club rules** still open (Liese and Richard): Directed Delivery tier, when Limited's 30 requests reset, Instant Credit rules, Swap Fee refunds, Book Journal contents, the founding year. Full list: `docs/questions.md`.
- No browser-based checks yet (an axe accessibility scan and click-through tests); the build machine has no browser.
