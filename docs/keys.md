# Keys and settings for payments, postage, email and book details

Everything below is added by Austin in the **Cloudflare dashboard** (Workers & Pages → `paperbackswap-com` → Settings → Variables and Secrets). Never in the repo, chat or project files. Each account is created under the PBS company email. (For now, Dec 16, Austin is using his personal email for the test accounts; they move to PBS before launch.)

Until a key is added, the site runs a stand-in that never leaves Cloudflare: a pretend test card in the Kiosk, clearly marked TEST postage labels, and email kept in the outbox (readable on the Staff Desk, Kiosk and email page). The test site works end to end without any of these.

## The safety switches (leave these alone until launch)

| Setting | Type | What it does |
|---|---|---|
| `PAYMENTS_LIVE` | Variable | Only `yes` lets a live Stripe key (`sk_live_…`) work. Without it a live key turns payments off. |
| `POSTAGE_LIVE` | Variable | Only `yes` lets a production EasyPost key (`EZAK…`) work. |
| `EMAIL_LIVE` | Variable | Only `yes` lets Postmark email every member. Without it, only the addresses in `EMAIL_TEST_ALLOW` get real email. |

Sample members (`@example.test`) are never emailed, in any mode.

## Stripe (Kiosk payments), test mode

1. Create the Stripe account (PBS email). Stay in **Test mode** (toggle at the top of the dashboard).
2. Developers → API keys → copy the **Secret key** that starts with `sk_test_`. Add it as secret `STRIPE_SECRET_KEY`.
3. Developers → Webhooks → Add endpoint: `https://paperbackswap-com.paperbackswap.workers.dev/api/hooks/stripe`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` and `charge.succeeded` (the last one gives the card fingerprint the new-member review uses to spot one card behind several accounts). Copy the **Signing secret** (`whsec_…`) and add it as secret `STRIPE_WEBHOOK_SECRET`.
4. Try it: Kiosk → Buy credits → Pay by card → card number `4242 4242 4242 4242`, any future date, any CVC.

The site doesn't need the webhook to work (the Kiosk also asks Stripe directly when you come back from paying), but the webhook catches payments where the member closes the tab.

## EasyPost (Printable Postage), test mode

1. Create the EasyPost account (PBS email).
2. Account → API Keys → copy the **Test** key (starts with `EZTK`). Add it as secret `EASYPOST_API_KEY`.
3. Account → Webhooks → add `https://paperbackswap-com.paperbackswap.workers.dev/api/hooks/easypost` with a webhook secret you make up (a long random string). Add the same string as secret `EASYPOST_WEBHOOK_SECRET`.
4. Optional, recommended: keep our own copy of each label PDF (EasyPost's link expires). In Cloudflare → R2, create a bucket named `pbs-labels`, then uncomment the `r2_buckets` lines in `wrangler.jsonc` (ask Claude to do it once the bucket exists; deploying with the lines in before the bucket exists fails).

## Postmark (email), test mode

1. Create the Postmark account (PBS email). Make a server named "PaperBackSwap test". While Postmark has the account in its approval period it only delivers to the account's own domain, which is fine for testing.
2. Sender Signatures → verify the From address (for example `librarian@paperbackswap.com`; DNS records go on the paperbackswap.com domain, which is the job of whoever runs the DNS). Add it as variable `EMAIL_FROM`, for example `PaperBackSwap Librarian <librarian@paperbackswap.com>`.
3. Server → API Tokens → copy the **Server API token**. Add it as secret `POSTMARK_SERVER_TOKEN`.
4. Add variable `EMAIL_TEST_ALLOW` with the addresses that may get real test email, comma-separated (Austin's, Liese's). Everyone else stays in the outbox.
5. Server → Webhooks → add `https://paperbackswap-com.paperbackswap.workers.dev/api/hooks/postmark?token=…` with a long random token you make up, and tick **Bounce**, **Spam Complaint** and **Subscription Change**. Add the same token as secret `POSTMARK_WEBHOOK_TOKEN`.

## Google Books (covers and descriptions, C20), free

Made Dec 17 on Austin's personal Google account (moves to PBS before launch): Google Cloud project "PaperBackSwap Test Site", Books API only, no billing. To add it: Google Cloud console → APIs & Services → Credentials → "PBS test site - book covers" → Show key → copy. Add it as secret `GOOGLE_BOOKS_KEY`. Without it the site still works, but lookups share Google's small anonymous daily limit.

To replace it (if it leaks, or at the move to the PBS account): create a new key on the Credentials page, restricted to the Books API, paste it over the `GOOGLE_BOOKS_KEY` secret, then delete the old key. At the move, make the new project and key under the PBS account and delete this project afterwards.

## Other

| Setting | Type | Default |
|---|---|---|
| `SITE_URL` | Variable | `https://paperbackswap-com.paperbackswap.workers.dev` (links in emails, Stripe return pages). Change at cutover. |
| `POSTMARK_STREAM` | Variable | `outbound` |
| `STRIPE_TAX` | Variable | Off. `yes` turns on Stripe Tax in Checkout. Only after PBS's accountant says which Kiosk sales owe sales tax and Stripe Tax is set up in the dashboard. |

The Staff Desk page "Kiosk payments, refunds and email" (`/staff-money/`) shows which of these are connected, without ever showing a key.
| `SEARCH_ENGINES` | Variable | Off. `on` opens the public pages and book pages to search engines (robots.txt, sitemaps, index tags). Set **on production only, on launch day** (launch list C33). It never opens the test address or staging, whatever is set. |
| `READ_ONLY` | Variable | Off. `yes` pauses every change on the site (moving day, or an emergency while the database is being worked on). The Staff Desk has its own switch for everyday use. `READ_ONLY_MESSAGE` sets the banner text. |
| `TELL_A_FRIEND` | Variable | Off. `yes` lets Tell a Friend send real invitations once `EMAIL_LIVE=yes`. Austin approves first (opt-out link and email rules: questions.md #9). |
