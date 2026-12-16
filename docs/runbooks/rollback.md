# Rollback runbook: going back to the old site

Launch list C35. For the first 24 hours after the domain points to the new site. After 24 hours, fix forward instead: too much new activity would have to be replayed.

## Stop conditions (any one, and it can't be fixed within an hour)
- The nightly or a manual ledger check shows balances that don't add up, and we can't explain it.
- Members can't sign in in numbers (more than a handful of Help questions in an hour about it).
- Payments are taken but not credited, or credited twice.
- Email isn't arriving (Postmark shows bounces or nothing sent) and sign-in depends on it.
- The site is down or erroring for more than 15 minutes.

Austin decides. If he can't be reached in 30 minutes, Liese decides.

## Steps (about 30 minutes)
1. **Pause the new site**: Staff Desk → Read-only mode on, message "We're having a hiccup and are switching back to the old site for a little while. Nothing you did is lost." This stops any further changes.
2. **Note the time.** Everything members did on the new site between the domain switch and now has to be carried back by hand.
3. **Export what changed on the new site**: from the production database (read-only Neon role), list everything since the switch time: new requests and status changes, posted and removed books, new wishes, Kiosk payments, PBS Money and credit changes (the `ledger_entries` table, newest first, is the full money record), new members.
4. **Point the domain back** (Austin, Cloudflare DNS): paperbackswap.com and www to the old site (the low TTL set before launch makes this take minutes).
5. **Unfreeze the old site** (Daniel): read-only off, scheduled jobs and emails on.
6. **Turn live payments off on the new site**: set `PAYMENTS_LIVE`, `POSTAGE_LIVE`, `EMAIL_LIVE` back to unset, so nothing can be charged there.
7. **Replay by hand** (staff, with the list from step 3): enter each new request, posting and payment on the old site's admin. Refund any new-site card payment that can't be carried over (Stripe dashboard), and tell the member.
8. **Tell members**: short email and a banner on the old site. Answer Help questions.
9. **Find the cause** before trying again. A second attempt follows the cutover runbook from step 9 (go or no-go).
