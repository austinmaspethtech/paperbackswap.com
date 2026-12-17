# Book details (covers and descriptions)

**Status: Approved 2026-12-16 [Austin]. Server lookup built; covers showing.**

**What it does:** For any ISBN, the server finds the cover, description, publisher, year and page count. It asks Open Library first (free, open data), then Google Books (free, daily limit). ISBNdb (paid) is ready to switch on with a key. Each answer is saved in `book_metadata`, so a book is looked up once (found: kept 30 days; not found: tried again after 7). Descriptions show their source.

**Not included:** reviews or ratings from other sites. Reviews are only our members' own.

**Done looks like:**
- Every catalog book shows a real cover or the designed placeholder, never a broken image.
- Covers copied to our own storage (Cloudflare R2), so we don't lean on Open Library's limits. (Not yet.)
- A back-fill of the whole catalog (C20, `src/server/backfill.js`): the 15-minute cron looks up `BACKFILL_PER_RUN` books (default 60) that have no details yet, Open Library first, then Google Books with the `GOOGLE_BOOKS_KEY` secret (added Dec 17). Runs on the full catalog once the export arrives.
