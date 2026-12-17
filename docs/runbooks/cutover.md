# Cutover runbook: moving the club to the new site

Launch list C35, following section 6 of the launch to-do list. Owner: Austin. Every step has who does it, how, and how we know it worked. **Stop rule:** any balance that doesn't match the old system to the cent stops the launch (go to the rollback runbook, or don't start).

## Weeks before
1. **Build done**: all C items finished, CI green on all three browsers, last QA round has nothing urgent.
2. **Accounts ready** (Austin): PBS-owned Cloudflare (Workers Paid), GitHub, Neon (staging + production), Stripe, EasyPost, Postmark and a Google Cloud project with a Books-only key (`GOOGLE_BOOKS_KEY`, see `docs/keys.md`), with test keys. Settings: `docs/environments.md`.
3. **Email set up early** (whoever runs DNS): Postmark's SPF, DKIM and DMARC records added to paperbackswap.com, merged with today's records so the old site's mail keeps working. Check: Postmark shows the domain verified.
4. **Import fitted** (Claude): Daniel's real file layout arrives (D1); adjust `ALIASES` in `src/server/importer.js`; rehearse on the full-size invented export (`docs/import.md`). Check: 0 differences.
5. **Rehearsal on real data** (Austin runs, Claude helps): full export into the **staging** database with `scripts/import-legacy.mjs --commit`. Check: 0 differences; the ledger check balances; Liese compares 20 members against the old admin (credits, PBS Money, Wish List places, open swaps).
6. **Staff try it** (Liese and staff): staging site, real-data copy, test mode. Walk through `docs/staff-handbook.md`. Note anything confusing.
7. **Early preview** (if Austin approves A11): a handful of long-time members on staging.
8. **Members told**, one week ahead: banner on the old site and an email with the date, what's changing, and that books, credits, PBS Money and place in line all come along.
9. **Go or no-go**: Austin, Liese, Daniel and Dina agree. Two days before, lower the DNS refresh time (TTL) for paperbackswap.com and www to 5 minutes.

## Launch day (plan about 2 hours; start early morning Eastern)
10. **Freeze the old site** (Daniel): read-only with a banner; its scheduled jobs and emails stop (D25). Note the exact time.
11. **Freeze the new site too**: production Worker deployed (`npx wrangler deploy --env production`) with `READ_ONLY=yes`, so nothing changes while we load.
12. **Final export and import** (Daniel, then Austin): a final **full** export taken after the freeze, imported into the clean production database with `--commit`. (We re-import everything rather than a "changes since" import: one path, already rehearsed, under 4 minutes at full size.) Check: 0 differences; `node scripts/rehearse-import.mjs` style ledger check balances; member, book and wish counts match Daniel's.
13. **Clear test leftovers**: production never had Sample data (it's a fresh database). On any database that did, run `scripts/remove-sample.mjs --yes` and delete the "Load sample data" CI step. Test-mode sign-in codes turn off by themselves once `EMAIL_LIVE=yes`.
14. **Live keys on** (Austin): production secrets switched to live Stripe, EasyPost and Postmark keys; set `PAYMENTS_LIVE=yes`, `POSTAGE_LIVE=yes`, `EMAIL_LIVE=yes`; `SITE_URL=https://www.paperbackswap.com`. Update the Stripe, EasyPost and Postmark webhook addresses to the production domain.
15. **Open to search engines**: `SEARCH_ENGINES=on` on production only. Check: `https://www.paperbackswap.com/robots.txt` lists the sitemap; a book page has `index, follow`; the Member Card still says `noindex`.
16. **Point the domain** (Austin, Cloudflare DNS): paperbackswap.com and www to the production Worker (custom domains in `wrangler.jsonc`). The old site moves to a private address, read-only, kept 30 days. Check from a phone on cellular data.
17. **Turn read-only off**: remove `READ_ONLY` (redeploy) and check the banner is gone.
18. **Smoke test** (a staff member, with real cards and a real address): sign in; order a book; post a book; add a wish; buy a $5 credit and refund it; buy a label and void it; get the emails at Gmail, Yahoo, AOL and Outlook. Check the Staff Desk: payments, outbox (sent, not held), staff log.
19. **Announce**: the member email goes out ("We've moved"). Set the GitHub variable `UPTIME_URL=https://www.paperbackswap.com`.

## After launch
20. **Watch 72 hours**: Workers Logs errors, sign-in failures, bounced email (Blocked addresses), the nightly ledger check, the Help queue. A short check-in each day.
21. **Rollback window**: first 24 hours, see `rollback.md` for stop conditions.
22. **Close out at 30 days**: old site switched off and archived; Google Search Console shows redirects working (`scripts/check-redirects.mjs` against Daniel's URL list beforehand); PayPal closes after its refund window (DI10).
