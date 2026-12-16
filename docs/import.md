# Importing the old site's data

`scripts/import-legacy.mjs` loads Daniel's export into the new database. It was written before we saw the export, so column names are matched generously (`ALIASES` in `src/server/importer.js`). Adjust them once the real files arrive.

## What to ask Daniel for

CSV files (UTF-8, first row = column names), one per table. Any column names are fine; these are the ones we guessed:

| File | Columns |
|---|---|
| members.csv | member id, email, first name, last name, screen name, join date, status, password hash (+ address columns if they live here) |
| addresses.csv | member id, address 1, address 2, city, state, zip (if separate) |
| memberships.csv | member id, membership type, start date, end date |
| balances.csv | member id, book credits, free swaps, PBS Money (dollars) |
| books.csv | ISBN, title, author, binding/format, genre |
| bookshelf.csv | member id, ISBN, condition note, date posted |
| wishlist.csv | member id, ISBN, **date added** (this is the place in line), on hold, auto-request |
| requests.csv | request id, ISBN, requester id, sender id, status, request / accept / mail dates, credits (open requests are enough) |
| reviews.csv | member id, ISBN, rating, review text, date |

Also ask: which hashing the old passwords use (so members can keep them), and the old site's 200 most-visited URLs (to check the redirects).

The export holds real member data. It goes from Daniel to Austin directly, never into the repo, chat or project files.

## How to run it

1. Make a fresh Neon database (not the test site's, which holds Sample data). Run `npm run migrate` against it.
2. Rehearse: `DATABASE_URL=... node scripts/import-legacy.mjs ./export`. Nothing is saved. Read the report: counts, skipped rows with reasons, and the balance reconciliation.
3. When the reconciliation shows **0 differences** and the skipped rows make sense, run it again with `--commit`.

## What it does
- Keeps old member numbers (`legacy_id`) and Wish List dates, so everyone keeps their place in line.
- Writes one opening-balance ledger entry per member and kind. Running it twice is refused, so balances can't be doubled.
- Groups ISBNs of the same title and author into one book.
- Re-creates open requests, which then follow the new rules (the old balances already had the requester's credit taken off).
- Keeps old password hashes as `legacy`. Members sign in by emailed code until the hash type is known.
- A la Carte members have no membership row, as in the new system.
