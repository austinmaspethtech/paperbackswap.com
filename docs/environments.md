# Environments, secrets, backups and monitoring

Launch list C30 and C32. Austin creates every account and key under the PBS company email; nothing secret goes in the repo or chat. `docs/keys.md` explains each provider key in detail.

## The three set-ups

| | Test site (today) | Staging | Production |
|---|---|---|---|
| Worker | `paperbackswap-com` | `paperbackswap-staging` | `paperbackswap-production` |
| Address | paperbackswap-com.paperbackswap.workers.dev | staging.paperbackswap.com (behind Cloudflare Access) | www.paperbackswap.com and paperbackswap.com |
| Deploys | automatically from `rebuild-test-site` | `npx wrangler deploy --env staging` | `npx wrangler deploy --env production` (cutover day) |
| Database | Neon (Austin's personal account, Sample data) | its own Neon database, PBS account; the real-data rehearsal goes here | its own Neon database, PBS account, paid plan with restore points |
| Data | Sample only | a copy of the real export, private | the real club |
| Payments, postage, email | test mode | test mode | live keys only at cutover |
| Search engines | closed | closed (always) | `SEARCH_ENGINES=on` on launch day |

Config lives in `wrangler.jsonc` (`env.staging`, `env.production`). The ids for Hyperdrive and the R2 buckets are commented out until Austin creates them.

### Steps for Austin (PBS Cloudflare account)
1. Workers Paid plan ($5/month): needed for password sign-in, longer cron jobs and Hyperdrive.
2. Two Neon databases (or Neon branches) under the PBS account: `pbs-staging` and `pbs-production`. Run `npm run migrate` against each.
3. Hyperdrive: Workers → Hyperdrive → create one config per database (paste the Neon connection string there, not in chat). Put each id into `wrangler.jsonc`. With Hyperdrive set, the Worker connects through it; without it, it uses `DATABASE_URL`.
4. R2 buckets: `pbs-labels`, `pbs-labels-staging`, `pbs-covers` (shared by all three sites), `pbs-backups`, `pbs-backups-staging`. Lifecycle rules: on the backups buckets delete objects after 35 days; on `pbs-covers` delete the `covers-none/` prefix after 30 days (so books that had no cover get checked again).
5. Staging: Zero Trust → Access → protect `staging.paperbackswap.com` so only staff emails get in.
6. Add the secrets below to each Worker (Settings → Variables and Secrets).

## Every setting, by name

Secrets (encrypted, in Cloudflare unless marked GitHub):

| Name | Where | What it is |
|---|---|---|
| `DATABASE_URL` | Cloudflare, and GitHub (CI migrations for the test site) | Database connection string (only when Hyperdrive isn't used) |
| `TURNSTILE_SECRET` | Cloudflare | Human check, server half |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Cloudflare | Kiosk payments |
| `EASYPOST_API_KEY`, `EASYPOST_WEBHOOK_SECRET` | Cloudflare | Printable Postage |
| `POSTMARK_SERVER_TOKEN`, `POSTMARK_WEBHOOK_TOKEN` | Cloudflare | Email |
| `GOOGLE_BOOKS_KEY`, `ISBNDB_KEY` | Cloudflare | Book details (optional) |
| `BACKUP_DATABASE_URL` | GitHub | The production database, for the nightly backup (a read-only Neon role is enough) |
| `BACKUP_PASSPHRASE` | GitHub | Encrypts each backup. Also keep it in the PBS password manager: without it a backup can't be opened |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID` | GitHub | An R2 API token limited to the backups bucket (Object Read and Write) |

Variables (not secret):

| Name | Where | Default |
|---|---|---|
| `TURNSTILE_SITE_KEY` | Cloudflare | none (human check off) |
| `SITE_URL` | Cloudflare | set per environment in `wrangler.jsonc` |
| `EMAIL_FROM`, `EMAIL_TEST_ALLOW`, `POSTMARK_STREAM` | Cloudflare | see `docs/keys.md` |
| `PAYMENTS_LIVE`, `POSTAGE_LIVE`, `EMAIL_LIVE` | Cloudflare | unset = test mode. `yes` only at cutover, production only |
| `STRIPE_TAX` | Cloudflare | off |
| `SEARCH_ENGINES` | Cloudflare | off. `on` in production on launch day |
| `READ_ONLY`, `READ_ONLY_MESSAGE` | Cloudflare | off. Emergency pause |
| `R2_BACKUP_BUCKET` | GitHub variable | `pbs-backups` |
| `UPTIME_URL` | GitHub variable | the test site. Set to `https://www.paperbackswap.com` at cutover |

Bindings (in `wrangler.jsonc`, not the dashboard): `ASSETS`, `HYPERDRIVE`, `LABELS`, `COVERS`. Backups go to R2 from GitHub, not through a binding.

Optional variable `BACKFILL_PER_RUN` (default 60): how many books the 15-minute job looks up covers and descriptions for (C20). `0` pauses it.

## Backups (C32)
- Neon keeps its own restore points (point-in-time restore on the paid plan). That's the first line.
- On top of that, `.github/workflows/backup.yml` runs every night at about 2:30 AM Eastern: a full `pg_dump`, encrypted with `BACKUP_PASSPHRASE`, saved to R2 as `daily/pbs-YYYY-MM-DD.dump.enc`. Kept 35 days by the bucket's lifecycle rule. It skips until the secrets exist.

## Monitoring (C32)
- **Errors:** Workers Logs is on (`observability` in `wrangler.jsonc`). Cloudflare dashboard → the Worker → Logs. Every server error is logged with its stack.
- **Uptime:** `.github/workflows/uptime.yml` calls `/api/health` every 30 minutes. If it fails three times in a row, the run fails and GitHub emails the repository owner. Health covers the database, email stuck over an hour, requests past their deadline (the sweep isn't running) and last night's ledger check.
- **Money:** the nightly ledger check (C21) emails staff if any balance doesn't add up.
- Optional later: Cloudflare Notifications for Worker error spikes (Account → Notifications).

## Restore drill (do it once on staging before launch, then every 3 months)
1. Download last night's file from the R2 backups bucket (dashboard → R2 → `pbs-backups` → `daily/`).
2. Decrypt: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in pbs-DATE.dump.enc -out pbs.dump` (it asks for the passphrase).
3. Make an empty Neon branch or database called `restore-drill`.
4. Restore: `docker run --rm -i -e URL="<restore-drill connection string>" -v "$PWD:/w" postgres:17 pg_restore --no-owner --dbname "$URL" /w/pbs.dump`
5. Check it: point a copy of `scripts/rehearse-import.mjs`'s ledger check, or run `SELECT count(*) FROM members;` and compare with the Staff Desk numbers for that night; run the ledger check (`node -e` with `ledgerCheck`) and confirm it balances.
6. Note the time it took and the date in `docs/status.md`. Delete the `restore-drill` database.

To restore production for real: put the site in read-only mode (Staff Desk, or `READ_ONLY=yes`), restore into a new Neon branch, point Hyperdrive at it, check, then turn read-only off. Neon's own point-in-time restore is faster when the problem is recent; use the R2 copy if Neon itself is the problem.
