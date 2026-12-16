# New PaperBackSwap

The replacement for paperbackswap.com, a US book-swapping club (since 2004, unconfirmed), run by Austin Pickering. Not live yet. **Read `docs/status.md` first**, then `docs/decisions.md`.

**Folders:** `src/` site (pages, layouts, `lib/rules.js` club rules, `lib/ledger.js` credits and money, `server/` API) · `worker/` Cloudflare entry · `db/migrations/` Postgres schema · `tests/` unit tests · `scripts/` build checks · `public/brand/` logos (use as-is) · `docs/` status, decisions, `features/` (one file per feature), `legacy/` (the old site), design.md, librarian-voice.md, architecture.md, questions.md · `docs/archive/` old build notes, reference only.

**Hard rules**
- Never touch the live PaperBackSwap site, its admin or its database. Read nothing from them without Austin asking that session.
- Every account (GitHub, Cloudflare, Neon, Stripe, EasyPost, Postmark) stays under the PBS company email and is created by Austin. Exception for now: Neon is on Austin's personal account and must move to a PBS account before launch (see docs/decisions.md). No secrets in the repo.
- Stack: Astro on Cloudflare Pages, managed Postgres. Payments, postage and email run in test mode behind `src/server/providers.js` until Austin approves launch (keys: `docs/keys.md`).
- No real member data in the repo, chat or project files. Sample data is labeled "Sample".
- Keep noindex and the blocking robots.txt until cutover. Aim for WCAG 2.1 AA. No member-facing AI.
- Follow `docs/design.md` and `docs/librarian-voice.md` for anything members see. Don't guess club rules: add them to `docs/questions.md`.

**Every session:** run `npm test` and `npm run check` before pushing, and update `docs/status.md` and `docs/decisions.md` before you finish.
