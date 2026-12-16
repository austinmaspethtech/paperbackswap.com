# New PaperBackSwap: production architecture

Approved by Austin, Dec 16, 2026: **new stack, fully replace** the PHP 7.4 / MySQL system.

## Shape

| Layer | Choice | Why |
|---|---|---|
| Web | Astro on Cloudflare Pages (static pages where possible; server routes run as Pages Functions on Workers) | Fast everywhere, one codebase for pages and API routes, cheap at PBS's scale (about 25K active members, about 500 requests a day) |
| Database | Managed Postgres (Neon or Supabase), reached from Workers through Cloudflare Hyperdrive | Relational data, real transactions for the credit and money ledger, full-text search replaces Sphinx |
| Sign-in | Email + password (migrated hashes, re-hashed with Argon2id on first sign-in) plus emailed one-time codes; Cloudflare Turnstile on forms | Long-time members keep their passwords; no social logins needed at launch |
| Payments | Stripe (behind `src/lib/providers.js`) | Cards, Apple Pay, Google Pay; replaces PayPal-only Kiosk |
| Postage | EasyPost USPS (behind `src/lib/providers.js`) | Media Mail and Ground Advantage labels; tracking events can mark books mailed and received |
| Email | Postmark (behind an adapter) | Transactional mail with good deliverability; fixes the DMARC issues on the old system |
| Files | Cloudflare R2 | Book covers and Wrapper PDFs |
| Secrets | Cloudflare environment variables, set by Austin | Never in the repo |

## Money and credits: a ledger, not balances

Every change to a member's Book Credits, Free Swaps or PBS Money is a row in `ledger_entries`, written in the same database transaction as the thing that caused it (a request, a mailing, a purchase, a refund). A member's balance is the sum of their entries. This keeps the $123K of member money and 1.4 million credits auditable, and makes migration checkable: the opening balance entry for each member must equal the old system's balance to the cent.

Money is stored in whole cents. Credits and Free Swaps are whole numbers.

## Request lifecycle (one state machine)

`requested` → (sender says yes within 4 days) `accepted` → (mailed within 5 days, marked within 2 more) `mailed` → `received`

Side paths: `declined` / `expired` (no answer in time) / `canceled_by_requester` / `canceled_by_sender` / `lost` (26 days after mailing, 35 outside the lower 48) / `received_with_problem`.

The requester's credit is held when they request, returned on any cancel or loss, and paid to the sender on `received` (or on `mailed` for senders with Instant Credit, once that rule is confirmed).

## Migration (cutover plan)

1. Daniel exports the MySQL database (all tables, including password hashes) to Austin directly. It never passes through chat.
2. Import scripts load it into a staging Postgres, map old IDs to new ones, and write one opening-balance ledger entry per member.
3. Reconcile: credits, PBS Money, wish-list order and open requests must match the old system exactly. Any mismatch stops the cutover.
4. Freeze the old site (read-only banner), run a final delta import, point paperbackswap.com at the new site, keep the old one read-only for 30 days.

## Not decided yet
- Neon vs Supabase (both work; pick when Austin creates the PBS account).
- Whether SwapaCD and SwapaDVD fold into the same site.
- Instant Credit and Directed Delivery rules (Liese).
