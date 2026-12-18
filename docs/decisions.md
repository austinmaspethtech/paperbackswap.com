# Decisions

Approved choices only, newest at the bottom. Who approved is in brackets. Proposals that aren't approved live in `docs/features/` marked **Proposed**. Detailed history: `docs/archive/decisions-2026-11-25-to-12-16.md`.

## 2026-11-25
- Prices: Standard $25/yr, Limited $15/yr (30 requests with no Swap Fee, then 99¢), A la Carte free with a 99¢ Swap Fee, Printable Postage fee 55¢. [Austin]
- Wish List limits 500 / 200 / 100 (Standard / Limited / A la Carte). [Austin]
- New-member bonus: post 10 or more books, get 2 credits. [Austin]
- Kiosk credits: $5.00 each, $4.85 each for 3 or more, up to 30 a month. [club-rules.md]
- GitHub, Cloudflare and every other account under PBS, with a company email, created by Austin. [Austin]
- Invented sample members, posts, Hidden Gems and Honor Roll are allowed if labeled "Sample". [Austin]

## 2026-12-09
- Design language: `docs/design.md` v1.1. Early-2000s PaperBackSwap look (yellow frames, blue actions, Trebuchet, 8px radius, the logo files as-is) on a modern, accessible build. Wish Granted is the one celebratory moment. Replaces the earlier paper-and-ink, green and serif look. [Austin]
- Voice: `docs/librarian-voice.md`. [Austin, draft for review]

## 2026-12-16
- The Nov 25 build's code was lost; rebuild from the reference docs in `austinmaspethtech/paperbackswap.com`. [Austin]
- This is the **production replacement** for paperbackswap.com, not a throwaway test. [Austin]
- **New stack, fully replace** the PHP 7.4 / MySQL system: Astro on Cloudflare Pages, managed Postgres, Stripe, EasyPost, Postmark, then migrate and switch over. [Austin, decision card]
- Member and catalog data come only from a database export that Len makes and hands to Austin directly. No scraping the admin. [Austin]
- Every credit, Free Swap and cent is a ledger entry; balances are sums. [Builder, under the approved stack]
- Body text 18px (design.md minimum is 17) for older members. [Builder]
- Small Stamp text uses the `link` blue for contrast; the big Wish Granted stamp keeps `brand-blue`. [Builder]
- Repo context: short CLAUDE.md, `docs/status.md`, `docs/decisions.md`, `docs/features/`, `docs/legacy/`, updated at the end of every session. [Austin]
- Member-feedback proposals approved: at-a-glance strip, text-size control (A / A+ / A++), never cut off book titles. [Austin]
- Database setup runs in GitHub Actions: `scripts/migrate.mjs` applies `db/migrations/` once each, using a `DATABASE_URL` repo secret that Austin adds. The connection string never goes in the repo or chat. [Builder, under the approved stack]
- Cloudflare's current dashboard sets the site up as a Worker with static assets (the newer form of Pages). Same static Astro build; `wrangler.jsonc` points it at `dist/`. Every response also sends `X-Robots-Tag: noindex`. [Builder]
- Sign-in starts with emailed one-time codes (no passwords until the old hash format is known). Codes and session tokens are stored only as hashes; 5 tries per code, 5 codes an hour. [Builder]
- The API runs in the same Cloudflare Worker as the site (`/api/*`), reaching Neon with its serverless driver. Server tests run on PGlite, an in-memory Postgres, so `npm test` needs no network. [Builder]
- Wish List offer rules follow the assumptions in docs/questions.md #25 until Liese confirms. [Builder, unconfirmed]
- Book covers and descriptions are looked up by ISBN: Open Library first, then Google Books, with an ISBNdb slot for later (paid key). Results are saved in the database and the source is credited on the page. [Austin, Dec 16]
- Ratings and reviews are only our members' own: old ones are imported from Len's export, new ones are written on the site. No reviews are copied from other sites. [Austin, Dec 16]
- Test mode only: Sample members (reserved `@example.test` addresses) see their sign-in code on the page, so the test site can be tried without real email. It switches off by itself when real email (Postmark) is connected. Real addresses never get this. [Builder]
- Build out the rest of the site: Member Card, posting books, Wish List offers, Community, Help and staff tools. [Austin, Dec 16]
- Staff tools: staff are members with `is_staff`. Every staff change needs a reason and is written to `staff_actions`, which is never edited. Staff see a member's address only on that member's record. [Builder]
- A sender sees the requester's mailing address only after saying "I can mail it". [Builder]
- The member database export comes from Daniel (Len has left PBS). [Austin, Dec 16]
- Search runs in Postgres with trigram indexes (pg_trgm), not a separate search service. It's forgiving by design: partial words, any order, spacing, typos. That replaces the old site's Sphinx. [Builder]
- SwapaCD and SwapaDVD are left out for now and come later. The at-a-glance strip keeps its links to the current sister sites. [Austin, Dec 16]
- Built before the export arrives: Club Wish List, Box-O-Books, Book Journal, PBS Market, an import script for a guessed old schema, and redirects from old URLs. [Austin, Dec 16]
- The import runs only into a fresh database, refuses a database with Sample members, and must reconcile every balance to the cent before it's committed. [Builder]
- Austin approved all of QA round 1 and building the old-site gaps (Settings, Vacation Hold, Requestor Conditions, Transaction Archive, personal messages, TBR Pile and Reminder List, printable wrapper, forums, Giving, help center). Make reasonable calls within the hard rules. [Austin, Dec 16]
- The real site and the preview are told apart by the host name (`data-live` on `<html>`): on the real site sample data never shows; the preview keeps it. Pages must not use `data-live`, `data-membership` or `data-signed-in` as element markers, since `<html>` carries them. [Builder]
- Vacation Hold pauses the member's Bookshelf (nobody can request their books, and they aren't offered from Wish Lists). Their own wishes keep their place; auto-request wishes still order. Turning it off offers their free copies to waiting members. [Builder, matches the old Help pages]
- Turning off Wish List offer emails is the member's choice; the offer still shows on the Wish List and the strip. [Builder]
- Sample tester accounts (@example.test) aren't limited to 5 sign-in codes an hour. [Builder, from QA]
- A book that arrives with a problem still pays the sender (old-site default) and files a problem report; staff can give the requester a credit back. To confirm with Liese (questions.md #31). [Builder]
- Personal messages go by nickname or from a shared swap; members never see each other's email. 20 messages an hour. A reported message becomes a question on the Staff Desk. [Builder]
- Requestor Conditions are advisory: senders see the requester's wishes and may say they can't mail it; nothing blocks a request. [Builder, matches the old site as far as we know; questions.md #35]
- Members can edit and remove their own forum posts at any time; a removed post is hidden, not deleted, so staff keep the record. [Builder]
- Neon (database) runs on Austin's personal account for now, not a PBS company account. It must move to a PBS-owned account before launch. [Austin]

- Austin doesn't want work paused for his sign-off: decide as he would and bring only true blockers. The launch list runs in three parallel threads, with migration numbers split (below 100 here, 100–149 sign-in and joining, 150–199 payments, postage and email) so merges don't collide. The extras once marked for cutting (saved searches, series alerts, barcode scanning, friends and Stamps, Member of the Month, referrals, volunteer roles, Goodreads import, R2 covers) are kept, after the core. [Austin, Dec 16]
- Every push runs a phone-sized click-through test in CI alongside the unit tests. [Builder]
### Sign-in, joining and closing (C7-C10, C31) [Builder, under Austin's Dec 16 go-ahead to decide and keep moving]
- Passwords are hashed with **scrypt** (N=2^15, r=8, p=3), not Argon2id: Cloudflare Workers have no native Argon2 and a JavaScript copy would be too slow there. The scheme and settings are saved in each hash, so we can switch to Argon2id later and members are re-hashed quietly on their next sign-in.
- Password sign-in needs Cloudflare's **Workers Paid plan** ($5 a month): hashing takes about 0.2 seconds of computer time, more than the free plan's 10 ms.
- Emailed codes stay as a second way in, always. The human check (Turnstile) appears only on joining and after 3 wrong passwords; after 20 wrong in an hour, that email can only use a code for a while. Nobody is ever locked out.
- Old-site passwords wait on Daniel (D2); until then imported members sign in by code and can set a new password.
- Joining confirms the email with a code first. Standard and Limited start once paid in the Kiosk; until then a new member is A la Carte. The promise members agree to is versioned (`src/lib/agreement.js`), draft wording for Liese.
- New-member bonus: only for members who join on the new site, paid once at 10 books on the shelf (books taken down unmailed don't count).
- Closing an account keeps the records (status "closed"), takes books down, sets the Wish List aside, and forfeits credits, PBS Money and Free Swaps after a clear warning. It waits until swaps in progress are done. Staff can reopen.
- Security headers (CSP and friends) on every page and API answer. See `docs/security-review.md`.
- Database migrations 100-149 belong to sign-in work, so parallel branches don't collide.

- Payments, postage and email (Thread C, under Austin's Dec 16 go-ahead to build C11–C16 and the extras): Stripe Checkout (hosted page, no card data on our site), EasyPost, Postmark, all called with plain `fetch` so they run on Cloudflare Workers. Test mode is enforced in code: live keys are refused unless `PAYMENTS_LIVE`, `POSTAGE_LIVE` or `EMAIL_LIVE` is `yes`, and those are only set at launch. Without keys, stand-ins keep the test site usable. [Builder]
- Every Kiosk payment is a `payments` row; what it buys is written exactly once, pointing back to it (ledger `external_ref 'payment:<id>'`, or a membership, subscription or gift certificate row), so a webhook and the return page arriving together can't pay twice. [Builder]
- The 50¢ Kiosk fee is charged on every Kiosk purchase, including memberships and gift certificates (club-rules.md says "each Kiosk purchase"). [Builder, unconfirmed, questions.md #37]
- A membership bought while one is running starts the day after it ends; Limited to Standard ($10) changes the current year in place. [Builder]
- Extra wishes after a smaller membership follow questions.md #8 (sourced): oldest kept, newest to the Reminder List, restored if renewed within 14 days. [Builder, from the old Help pages]
- Printable Postage is paid from PBS Money only (top up in the Kiosk), as on the old site. The first USPS scan marks the book mailed; delivery does not mark it received (that proposal is still unapproved). [Builder]
- All email goes through one outbox and one `sendEmail()`; swap emails come from a database trigger so no code path can forget one. Codes (sign-in, joining, reset, gift) are removed from the outbox once sent. Hard bounces, spam complaints and Postmark suppressions put the address on a blocked list; members can ask to retry only after a soft suppression, staff can unblock anything (logged). [Builder]
- Optional emails (offers, swap updates, Reminder List, messages, Daily Digest) can be turned off and carry a one-click unsubscribe; the rest are essential. [Builder]
- Gift certificates: 5 or 10 credits and 1-year memberships from club-rules.md, plus PBS Money ($10–$100) from the launch list. They don't expire. [Builder; PBS Money gift certificates unconfirmed, questions.md #38]

- Stripe, EasyPost and Postmark test accounts are on Austin's personal email for now (like Neon). They must move to PBS-owned accounts before launch. [Austin, Dec 16]

- Stripe review (Dec 16, after Austin asked for Payments, Connect and Tax): **Connect is not used.** Members never pay each other money (swaps are credits, Box-O-Books is box for box) and the PBS Market sells PBS's own stock, so there is nobody to pay out to; Connect would add identity checks and fees for no gain. Revisit only if members ever sell to each other for cash. **Stripe Tax is built but off** (`STRIPE_TAX`) until PBS's accountant says which sales owe sales tax. Checkout and refunds use idempotency keys; expired sessions close the payment; a paid session whose amount doesn't match is not credited. [Builder]

- **Member rewards** (Dec 16, Austin asked for them; details in `docs/features/stamps-and-honor-roll.md`): Stamps, the Bookworm, the Honor Roll by week/month/year/all time, Member of the Week, Book of the Day/Week/Month, Hot Topic and Review of the Week, Helpful marks on reviews and Thank you on forum posts. Recognition only: no points, no cash value, counted fresh from real activity so moderation removes what spam earned. Marks count only from members 30+ days in with a finished swap. Member-facing words follow the voice guide (Stamps, Honor Roll; never points, leaderboard, unlock). [Builder, for Austin]
- **The new-member bonus becomes Welcome Credits**: 2 Book Credits set aside and shown at joining, added once the member has posted 10 books AND their first mailed book is marked received (no problem) by a member 30+ days in, at a different address. Once per member, once per home. Replaces "2 credits at 10 books posted". Liese to confirm (questions.md #32). [Austin asked for a sign-up reward tied to really mailing; Builder chose the rules]
- **Member of the Week earns 1 Book Credit**, only when staff choose them, once a week. The only other credit reward. [Builder]
- Migration numbers 200–249 belong to the rewards work. [Builder]

- The gift buyer sees only the last 4 characters of a gift code on the site; the full code is in the recipient's email and the buyer's receipt email, never stored in plain text. [Builder, QA round 5]
- **Welcome back for imported members** (Dec 16, Austin asked): their account, credits and PBS Money come over in the import; the first sign-in shows a Welcome Back page, gives the Welcome Back Stamp, and 1 Book Credit if the import shows a current paid membership (Standard or Limited). Once per account. [Austin asked for a reward for paying members; Builder chose 1 credit]
- **Welcome back for imported members** (Dec 16, Austin asked): their account, credits and PBS Money come over in the import; the first sign-in shows a Welcome Back page, gives the Welcome Back Stamp, and 1 Book Credit if the import shows a current paid membership (Standard or Limited). Once per account. The credit ends 90 days after launch; staff can change the last day on the Staff Desk. No GIPHY for now. [Austin, Dec 16, via the coordinator]
- **Community fun** (Dec 16, Austin asked): 6 emoji reactions on posts and reviews; the club's own 12 animated smilies instead of an outside GIF service (privacy, family-friendly, no accounts); photos in forum posts, each held for staff approval; covers and Bookworms on the spotlights, staff pictures optional; a Member Blogs forum. Details: `docs/features/community-fun.md`. [Builder]
- Photos are stored in Postgres (600 KB max each) until Cloudflare R2 is set up. [Builder]

- **More feeling** (Dec 16, Austin asked "how can we make the website have more feeling?"): copy travel by state with a tile map, thank-you notes from receiver to sender, a bigger Wish Granted page, Club Stories on Home, a draft Our Story page, Meet the Staff on Help, seasonal bands and Your Year in Books. Details: `docs/features/more-feeling.md`. [Austin asked; Builder chose the details]
- Copy travel shows **states only**, saved on the copy when it's posted, never a city or name. [Builder]
- Thank-you notes show without staff review first and can be reported; the email says a note is waiting but doesn't include it. Our Story has placeholders only, no invented facts. [Builder]
- **Press & Media** (Dec 16, Austin asked for all the old press coverage and member reviews): a `/press/` page with all 561 stories from the old Press & Media page, each with outlet, date, headline, byline, a one- or two-sentence quote copied word for word and a link (to the Wayback Machine's copy when the original is gone); the 4 covers the old page showed; 11 TV clips (still served from the old site) and 2 YouTube videos (click to load, youtube-nocookie); PBS's 4 press releases in full, marked historical; all 25 testimonials. Home gets a "Featured in" strip (text names of 8 national outlets, each tied to a real story; no trademark logos) and a "What members are saying" carousel (one at a time, 10 seconds, Previous/Next/Pause, still for reduce-motion). [Austin asked; Builder chose the layout, the quote rule and text instead of logos]
- **Press page follow-ups** (Dec 16): press contact is press@paperbackswap.com (from the releases); cover scans stay; TV clips keep playing from the old site until a later hosting decision; names stay as the old site shows them publicly. The photo caption waits for Austin. [Builder, under Austin's Dec 16 go-ahead to make calls for him]
- **Real names on the Press page** (Dec 16): testimonials keep their name lines as the old site shows them, and the press releases keep the members they name. This is an exception to "no real member data in the repo", because Austin asked for these published items as they are. Nothing else from member records is used. [Austin asked via the coordinator; flagged in `docs/features/press.md` for a check before launch]

## Placeholders in use, not confirmed by Austin
- Stripe (payments), EasyPost (postage) and Postmark (email) in test mode, server side in `src/server/providers.js`. Keys: `docs/keys.md`.
- Sender's credit is paid when the book is marked received (club default). Instant Credit on mailing is not built yet. (unconfirmed)
- Swap Fees are not refunded when a request is canceled. (unconfirmed, see docs/questions.md #24)
- The new-member bonus is 2 Welcome Credits, set aside at joining and added once the member has posted 10 books and their first mailed book has arrived without a problem (once per home). This replaces paying at 10 books posted, so the bonus can't be farmed by posting books never mailed. [Builder, from the rewards design; Dec 16]
- Threads B (sign-in and joining), C (payments, postage, email) and the rewards thread (Stamps, Honor Roll) are merged into `rebuild-test-site`. Migration ranges: below 100 main, 100–149 sign-in, 150–199 payments, 200+ rewards. [Builder]
- Cutover uses read-only mode plus a final full re-import, not a "changes since" import: the old site goes read-only, Daniel takes a final full export, and it is imported into a clean production database (a full-size rehearsal takes under 4 minutes). One import path is safer than two. Read-only mode is a Staff Desk switch (or the `READ_ONLY=yes` Cloudflare variable): pages show a banner, every change except signing in is refused, and the sweep pauses so no deadline passes while the club is paused. [Builder, launch list C18; Dec 16]
- **Grown-up classic + Book Passport** (design.md 1.2 supersedes v1.1 where they differ): the classic logo, PBS blue and a refined adult look. "Library Card" becomes **Member Card** everywhere (/library-card/ redirects). The Bookworm is replaced by a **Book Passport** of dated Stamps issued at places. There is an optional page-tip helper, off for imported members and on for new ones. [Austin, after Liese's review]
- **Colors match today's paperbackswap.com.** They were sampled from Austin's screenshot of its Press & Media page: page #F9FAFB, headings #336699, links #1A5B8F, text #1F2937, panels #E6F2FF with #99CCFF edges. Yellow is an accent only. [Austin]
- Home shows "The power of our community": $82M member savings, 656K+ books available, 10K+ members. The source is Austin (Dec 16), from the current site. Staff can edit the figures on the Staff Desk until the import gives live counts. The third figure keeps Austin's label "Members Online" (he confirmed it's a real stat). It becomes a live count after the import. [Austin]
- **The club map** (Liese): the Member Card shows every state a member's books went to and came from, with counts. It shows states only. The state is kept as it was on the day of the request (requests.ship_state). There are state Stamps at 10, 25 and all 50 states for sending and for receiving, plus "Beyond the Fifty" for DC, territories or APO/FPO. [Liese, via Austin]
- **Standing levels** (positive only, hard to farm): Member, Friend of the Club, Trusted Member, Senior Member and Distinguished Member. They count real swaps, years, and how many *different* established members said thank you. There are no stars and nothing negative. Kudos ("tip of the hat") are limited to once per member pair per year. [Liese's ask; thresholds: Builder, for Liese to confirm]
- **Thank-you credit**: 1 Book Credit, given by hand by staff to Distinguished Members. It is once per member per year and at most 10 a month. Nothing is automatic. [Liese: "an occasional extra credit"]
- **Mug list**: staff see long-time members (10+ years) due a PBS mug and mark it sent by hand. It is off until staff switch it on, and there is no automatic spending. [Liese]
- **Community photos and videos**:
  - The Photo Album, Mailbox Day hauls, Gatherings and Member Videos are all held for staff first.
  - Photos need alt text, and a consent tick when people are shown. Photo metadata is stripped.
  - Gatherings are in public places only. Venues with street numbers are refused, and only signed-in members see gatherings.
  - Videos are the member's own YouTube videos. They are embedded with youtube-nocookie and load only when the member presses play.
  - Book Clubs are forums by interest. [Austin]
- **One account per person** (Liese): new accounts wait in a Staff Desk "New members to review" queue. It shows likely duplicates by same or similar address, name, email pattern and Stripe card fingerprint, with the joining network as a weak sign only (stored as a salted hash). Staff approve the account, approve it as an exception (for example a school library account) or close it as a duplicate, moving its books, wishes and balances and reopening the older account. Welcome Credits wait until the account is approved. There are no ID checks. [Liese, via Austin; details: Builder]
- **Nicknames are required and unique**, ignoring capitals. Members sign in with a nickname or an email. An unknown nickname is answered exactly like an unknown email. Imported members without one choose one at first sign-in. Old nicknames that break today's rules are kept until Liese decides (questions.md #47). [Liese]
- **Sample swaps**: every Sample member starts with books on the way (one wished for), books to mail, requests to answer, requests waiting and received swaps. They are seeded once, not on every deploy, so testers' work isn't undone. Staff can replay them. [Austin]
- **Grant a Special Wish** lists works with wishes and no available copy, oldest wish first. **Unique Wishes** are works with 1 or 2 wishers and no available copy. [Austin, Liese; thresholds: Builder]
- **Books for Kids**: members pledge physical children's books, staff match each pledge with an approved school or a PBS hub, and members pay their own postage. It is pure giving with thank-you emails, and school addresses are never public. [Austin; details: Builder, questions.md #46]
- **Lost wished-for books** go back on the Wish List with their original date, following old Help page 313. [Builder]

- **No yellow anywhere** on the site or in emails. Banners, tips, panels, the Member Card edge, map highlights and the Wish Granted confetti use the current site's blues instead. This supersedes "yellow as an accent" above and design.md v1.1's yellow frames. [Austin, Dec 16]
## 2026-12-16 (2005 look)
- The site gets a mid-2000s personality, "the 2005 look": glossy blue tabs, beveled boxes with glossy title bars, faint pinstripes, Georgia headings, covers standing on wooden shelves, a ruled paper Member Card and a "New!" starburst on Home. Home has a main column and a sidebar of boxes on wide screens. Chosen from three mockups (https://claude.ai/artifact/RtaymRNpjELhANKSi2cj6T): A "The Reading Room" mixed with B "The Corner Bookshop". Built as one layer, `src/styles/look-2005.css`, on top of `global.css`; delete its import in `Base.astro` to turn it off. Colors stay today's paperbackswap.com blues, with no yellow. [Austin, picked the A+B mix]

## 2026-12-16 (Staff Desk tools, C28) [Builder, under Austin's go-ahead to decide and keep moving]
- **Volunteer roles** are Tour Guide, Book Data and Game Moderator, as on the old site. Only Book Data opens a tool (the Volunteer Desk); Game Moderators can hide posts in the Games forum only; Tour Guides get a label. Staff give and end roles with a logged reason.
- **Merging books** keeps the earlier wish date for a member who wished for both, and drops (and logs) a member's second review, list entry or parked wish rather than keeping two. Merges can't be undone, so the page asks twice.
- **Staff-written descriptions** win over Open Library and Google Books until staff clear them.
- **Market shipping** asks for the carrier and an optional tracking number and emails the member. Box-O-Books "check in" emails go at most once a week per trade.
- **Reports** count card payments only (PBS Money spent at the Kiosk was already counted when it was bought).
- **Migrations are never edited once pushed**; `scripts/migrate.mjs` refuses changed files, and only `rebuild-test-site` migrates Neon (after QA round 7's 500s).
- **Terms, Privacy and posting rules** are drafts (C34), written from the old site's Help pages and today's rules, marked Draft until Austin and a lawyer approve (questions.md #49).
- **Speed budget (C37):** 80 KB compressed per page up front (press page 130 KB), 50 KB per script; the logo stays as-is even though it is about 30 KB of every page. Hashed files are cached a year, pictures a week, pages always rechecked. [Builder]


## 2026-12-16 (Reviewer and build rules) [Austin]
- **Independent reviewer on every change.** A `reviewer` subagent (`.claude/agents/reviewer.md`, Claude Fable 5.2 at high effort, read-only tools) reviews every change before it merges into `rebuild-test-site`. The builder (Claude Opus 5.5, medium effort) fixes every BLOCKER and MAJOR and has the fixes re-reviewed; after 3 rounds without approval it stops and explains the disagreement to Austin. If the reviewer doesn't load on Fable 5.2, the builder tells Austin and never substitutes another model or reviews its own work.
- **Build loop, ask-first list and "always" rules** from Austin's lead-engineer prompt are in `CLAUDE.md`. Setup steps are skipped: sessions start from `CLAUDE.md` and `docs/status.md` and continue from the launch list. Austin's pace stays: no waiting for approval except on the ask-first list (money, going live, accounts and permissions, deleting, real people or member data, scope).
- **Project summary** (what it is, who it's for, what version 1 must and must not do, look, budget) is in `docs/vision.md`.

## 2026-12-17 (Decide it yourself)
- Builders don't ask Austin to approve decisions: take the recommended option, record it here, and keep going. Money is always talked through with him first. [Austin]
- Going live, accounts and permissions, irreversible deletes, and messages to real people or real member data stay on the ask-first list (the builder's own operating rules and the hard rules need them). The "scope" bullet was replaced by: what version 1 must do (`docs/vision.md`) stays Austin's call, and club rules still go to `docs/questions.md`. [Builder]
- `rebuild-test-site` becomes GitHub's default branch, so new sessions load CLAUDE.md and the reviewer. [Austin chose it; Austin switches it in GitHub settings, since Claude's GitHub access can't change repository settings.]

## 2026-12-17 (Google Books key for covers, C20) [Austin asked Claude to create it]
- **Google Books API key** for the cover and description back-fill. Google Cloud project "PaperBackSwap Test Site" (id `paperbackswap-test-site`, no organization) on Austin's personal Google account, like Neon, Stripe, EasyPost and Postmark for now; it moves to the PBS company account before launch. Only the Books API is enabled, the key works only for the Books API, and no billing account is attached, so it can't charge anything. No app restriction, because Cloudflare Workers have no fixed IP address. The key is kept in Google Cloud (where it can be shown again) and as the Worker secret `GOOGLE_BOOKS_KEY`, which Austin adds himself (Claude doesn't type keys into dashboards); it must never go in the repo, chat or project files (it appeared once in a session screenshot when created, see `docs/status.md`). [Austin; details: Builder]
- **CLAUDE.md lists every personal-account exception** (Neon, Stripe, EasyPost, Postmark, Google Cloud), not just Neon. [Austin, decision card, Dec 17]

## 2026-12-17 (Sample sign-in code not showing) [Builder; Austin reported it]
- Test mode only: Sample members' sign-in codes no longer share the 30-an-hour per-connection limit (all testing runs from Austin's computer, so it could lock everyone out); they have their own 600-an-hour limit. Real addresses keep the normal limits, and once real email is on, Sample members do too.
- Test mode only: typing a Sample-looking name that matches no active Sample member ("Sample Rosa", a typo, a closed Sample account) now says so on the sign-in page with the six one-word nicknames, instead of waiting for an email that never comes.
- That notice is decided from the address the name resolves to, so a real member whose nickname starts "Sample" is never told they don't exist. Trade-off, accepted because nicknames are public: on the test site, a "Sample…" name that gets no notice belongs to someone.

## 2026-12-17 (Design skills from Austin's list) [Austin asked; choices: Builder]
Austin asked for 12 third-party Claude skills (repos checked at: taste-skill 952435f, hallmark 04977e1, juliobsz/skills 9532295, site-clone f01d396, react-bits 6d8aba2, awesome-design-md f263c87, oil-motion e89f234, animate 7e5eb56, anymachine 13dfead, blender-to-web 23c7eeb, blueprint 2d3463e). Each was fetched, read and vetted for safety, license and fit with the PBS look (`docs/design.md`).
- **Added: Impeccable** (pbakaus/impeccable, Apache 2.0, commit `476a2f7`) as a project skill in `.claude/skills/impeccable/`, instructions only. Its engine (a launcher that downloads and runs a native binary) and its hook, live-browser and native-app files are left out, and a PBS section on top pins our look and forbids installs and settings changes. Use it for audit, critique, polish, harden, clarify and adapt passes. Details in its `SOURCE.md`.
- **Skipped, and why:**
  - Site Clone (cth9191/site-clone): copies other sites' designs and content.
  - Awesome DESIGN.md (VoltAgent/awesome-design-md): design systems taken from other companies' sites; using them would be copying another brand's look.
  - React Bits (DavidHDev/react-bits): a React animation component library, not a skill; MIT plus Commons Clause (limits selling it); flashy motion clashes with the grown-up 2005 look, and the site isn't React.
  - Taste Skill (Leonxlnx/taste-skill): its frontmatter installs a Stop hook that runs its own Node scripts after every turn, and its house rules (one section per screen, hero entrance, hover motion, figma.com and x.ai as the bar) fight the approved look.
  - Hallmark (Nutlope/hallmark): builds new landing pages from dealt themes, about 80 words a screen; PBS has a locked look and dense catalogue pages. Its comp step calls Together AI when a key is set, and it offers an edit hook. Overlaps Impeccable.
  - /awwwards and /jury (juliobsz/skills): award-site spectacle (WebGL, loaders, smooth scroll); /jury scores blind against that bar and would mark down the intentional 2005 look. Our checks and Impeccable's audit cover accessibility and speed.
  - Oil Motion (oil-oil/oil-motion): AI-generated frame animation through paid image and video APIs with a local key-entry server.
  - Animate (cth9191/animate): makes short explainer videos, not site design. Could help a future "how swapping works" video; add then if wanted.
  - AnyMachine (apekshik/anymachine), Blender to Web (cth9191/blender-to-web), Blueprint (Nyxera0x/blueprint): 3D modeling in Blender (robots, 3D heroes, houses); Blueprint can also call ElevenLabs. Not relevant to PBS.

## 2026-12-17 (Reading Lamp redone) [Austin asked; details chosen by Claude]
- The Reading Lamp is now a near-black page (#0E0F11) with off-white text (#ECEEF0, not pure white, to avoid glare), PBS blues lifted for the dark (headings #8FBCEE, links #9DC8FF) and neutral dark-grey panels. The old brown tones are gone. Austin: "it just goes like a weird brown... the background should be a black".
- A faint warm glow comes in from every screen edge, a little stronger from the top-left, like a lamp beside the computer. It is dim amber-orange, not yellow, sits over the page without catching clicks, and turns off for print, high-contrast and forced-colors settings.
- `npm run check` now reads the Lamp colors straight from `theme.css` and checks each pair both plain and under the glow, so the check can't drift from the theme.

## 2026-12-17 (Liese's answers 1-14, C36) [Builder; rules as the system works today]
Built (her answers):
- **Welcome Credits**: 2 Book Credits and 2 Free Swaps when the 10th book is posted. No mailed or received book is needed first.
- **Not Now** keeps the place, puts the wish on hold, and works once per book. Declining a wish-list offer removes the wish. An unanswered 48-hour offer also removes it.
- **Limited**: each paid Limited year grants 30 Free Swaps. They don't reset on the membership date and unused ones carry over.
- **Kiosk fee** (50 cents) is on every card purchase whatever is in the cart, and not on anything paid with PBS Money (so the PBS Market has none).
- **No PBS Money gift certificates.** Gift certificates never expire.
- **Membership refunds**: within 7 days of paying, none of the Book Credits used = full refund, 1 used = 50% of the yearly fee, 2 or more = nothing, none after 7 days. The Kiosk fee comes back only with a full refund. Unspent Free Swaps from a Limited year are taken back (up to 30). Staff can refund in full anyway, with a note. Closing an account: balances are not refunded, but a member may ask for a transfer to another member.
- **Requestor Conditions** notes can't ask for contact or discussion and can't hold emails, phone numbers or links. A sender may decline a request for any reason.
- **Daily Digest and offer emails start off** for new members (migration 023); nobody's saved choice changed.
- **Registration promise** is 18+, a US-mail area, no previous account, will mail books on request, will mark received promptly. Condition is shown when posting: not an ARC, no writing or highlighting on text pages, no liquid damage, not excessively worn ("readable" is not a criterion).
- Already matched, nothing to change: a problem report still credits the sender (the requester can ask for a refund); Wish List is date order with no points ranking; printable postage fee is waived once a month for Standard and once a quarter for Limited, and postage is paid only from PBS Money.
Reviewer round 1 fixes: the refund counts Book Credits (not ledger rows) used on requests since paying; a part refund records `refunded_cents` (migration 151) and the member email, report and Staff Desk show it; Not Now and a manual hold withdraw other open offers on that wish and an expired offer never deletes a held wish.
Round 2-3 fixes: Vacation Hold withdraws open offers and passes the copies on, and an expired offer never removes the wish of a member on vacation. Known and accepted: a copy passed on this way isn't offered to that member again when they un-hold (the wish keeps its place; they can request from the book page); a hold during an open offer doesn't use up Not Now (question in questions.md); a few stale comments in rules.js and rewards.js are left for a cleanup.
Not built (gaps): Instant Credit (when built, a lost book must not take the credit back); Directed Delivery and requesting several copies, for both Limited and Standard.
PROPOSED by Liese, NOT BUILT (her bracketed suggestions; Austin decides):
- An unanswered 48-hour offer should act like Not Now (keep the place, hold the wish) instead of removing the wish.
- Limited's 30 Free Swaps should expire with the membership.
- We should sell PBS Money gift certificates.
- Daily Digest and offer emails should be on by default, with an opt-out after members choose favorite genres.
- Not Now once per ISBN (the site counts once per work).

## 2026-12-17 (Liese's second email, questions 1-5) [Builder; rules as the system works today]
Built:
- **A new request reaches the sender an hour later** (migration 024, `requests.sender_sees_at`). The requester sees when, and can cancel or add books first. A personal message about the request skips the wait. The sender's list, counts and Daily Digest all wait.
- **No cancel once the sender opens or prints the address.** The new site has no "printed" status, so the equivalent is `address_viewed_at`: set when the sender chooses Show address (the Member Card now asks first), prints the Wrapper, or buys Printable Postage. After that the requester gets `address_printed` and the button goes away. Staff can still cancel.
- **A book nobody marks received is lost, no credit.** The exception for an inactive requester is built: if they haven't been seen for 14 days, they get a login reminder 7 and 2 days before the decision day; if they still haven't logged in on that day, the system marks it received (`received_by_system`) and the sender is credited.
- **A lost book with other copies available goes on the Reminder List**, not the Wish List; with none available it goes back on the Wish List in its old place.
- Already matched: one Free Swap per Printable Postage package (given to Limited members when the label is bought, taken back if it's voided; Standard members don't use Free Swaps).
PROPOSED by Liese, NOT BUILT:
- A sender button "the requestor asked me to cancel this", acting like staff's requestor cancel (the book returns to the sender's shelf, the request is canceled). For a sender who printed postage, it must tell them to ask the team for a postage refund. Members can't cancel printed postage because of fraud.
Not built (gaps):
- **Instant (guaranteed) credit**: the sender is credited when marking mailed with Printable Postage, even if the book is lost later; only for senders with good sending records.
- **Adding more books to a request** during the hour so the sender gets one request for all of them.
- Review round 1 fixes: the sender can't accept or decline during the hidden hour (not found); reminders are at least 2 days apart and the system marks a book received only if a reminder went out at least 1.5 days before; opening the address is one gated statement (needs an address on file, sender, accepted); migration 024 also backfills `address_viewed_at` for requests already accepted.
- Cutover note: imported members have no last-seen date, so they count as inactive until their first sign-in. When importing, carry the last login over (or stamp it at cutover) so the inactive-requester rule doesn't mark their books received. Imported accepted requests also need `address_viewed_at` set.
- Known: the sender-side request emails (`request_to_answer` etc.) are not queued today; senders learn through the Member Card and Daily Digest. Not changed here.
- Known and accepted (round 2): during the hidden hour a sender who tries to take a copy down still gets "someone has requested it" (and the account-closing preview counts it), rather than a silent cancel; the Bookshelf tag and the lists stay hidden. The importer stamps `address_viewed_at` on imported accepted and mailed requests. The adding-books-to-a-request idea is not built (see gaps above).

## 2026-12-17 (Liese's third email: the six Dec 16 club-rule questions) [Builder; rules as the system works today]
Checked against the site and built where it differed:
- **Canceling gives back the Swap Fee (99 cents) or the Free Swap that request used**, along with the Book Credit. The same happens when the sender declines, the request runs out, the sender cancels, or the book is lost (any request that ends without the book arriving).
- **The wish comes back with its original date**, so it keeps its place in line, on any of those endings. (A lost book that can be had from another copy goes on the Reminder List instead, per her second email.) A copy is never offered straight back to a member whose request for it already ended.
- **System action date.** The mailed date is day one, so a book is declared lost (or marked received for an inactive requester) on day 26, or day 35 if either member is outside the lower 48 (`systemActionDate`). Before, the site acted a day or two later.
Already matched: Limited's 30 Free Swaps never reset (30 tokens per paid year); wish offers last 48 hours and an unanswered one removes the wish and passes the copy on.
Not built (gap): **Directed Delivery** for Limited and Standard: the request goes to the closest, quickest-to-respond sender with the best sending record. It needs a sender ranking and a way to measure distance; it is the largest remaining gap from Liese's answers.
Known: a late arrival (marked received after it was declared lost) does not take the refunded Swap Fee back. 
PROPOSED by Liese, NOT BUILT (repeated from her earlier email): Limited's 30 Free Swaps should expire with the membership year and need a renewal to get 30 more; a missed Wish List offer should put the wish on hold (with its original date) instead of removing it.
Review fixes: a restored wish is offered any copy already on the shelf; a late arrival removes the wish or Reminder List entry the loss put back. Known: a restored wish comes back with default settings (not on hold, auto-request off, any format) and isn't checked against the wish limit (it only ever returns what the member already had); the day-26 day is a UTC day; imported open requests have no fee rows, so a cancel after cutover gives no fee back unless the import records them.

## 2026-12-17 (Liese's fourth email: answers 15-19) [Builder; as the system works today]
- **Forums.** Added The Book Bazaar and Current Affairs and Politics (migration 025). Politics is members-only: guests get a 403 on its topics and topic pages, and it is left out of forum search for guests (it is also noindex like the rest of the test site). Politics is allowed only there, with a relaxed courtesy rule (community page rule text). Which other forums are members-only is Liese's call (questions.md); the flag is `forums.members_only`.
- **Thank-you notes.** Liese: thanks belong in Mark Received, not a separate feature. Dropped the 60-day limit on the later note; the Mark Received thank-you step stays and the note can still be sent from My History without a deadline.
- **Nicknames are permanent and unique.** Members can set one once (blank, imported) but never change it; staff change one on request from the Staff Desk (logged as `set_nickname`, needs a reason).
- **Book Journal** is now a private house catalogue: where each book is kept, who it is lent to and since when (migration 027), with a location filter and a "lent out" list. It is still the $8 a year service.
- **Books for Schools** replaces Books for Kids: gifts of Book Credits or PBS Money toward a vetted school's goal, PBS buys new books at the goal, no mailing, no receiving address. A credit is worth $5 toward a goal (the credit price). Yearly apples on the member page. Details: docs/features/books-for-kids.md.
- PROPOSED by Liese, NOT BUILT: none new in this email (apples were her "would be great" and are built).
- Review fixes (fourth email): the members-only Politics forum is hidden from guests on every public path: forum topics, topic, forum search, Home "talking about", Hot Topic (including staff picks) and its photos (404 for guests, private cache). Members-only checks now default to guest. A school that already holds gifts can't be closed or declined until books are bought; approving needs a goal; "bought"/"delivered" can only be recorded once. The apple is an inline SVG, not an emoji. Gifts past a goal are still accepted until staff mark the books bought (excess question logged). Staff can't "change" a nickname to the same one. The Bazaar blurb is neutral (whether members may sell there is Liese's call).

## 2026-12-17 (Reading Lamp review fixes, applied when the waiting patches went in)
- Reviewer (Fable) on the Reading Lamp redo: APPROVE_WITH_FIXES. Fixed: blue text and focus rings use the lifted blue in the Lamp, corner glow halved (to stop it reading as brown), more pairs plus a pointer-events check in `check-site.mjs`. Not changed: input border contrast (same as light mode) and the wood tones in look-2005.css (still brownish; Austin to look).
- All six waiting patches plus branch `claude/c36b-liese-answers-2` (Liese emails 1-4) are now on `rebuild-test-site`. Migrations in order: 023, 024, 025, 026, 027, 151.

## 2026-12-17 Empty and hyphenated forums
Members couldn't start a post in the Club forums (club-scifi, club-mysteries and so on) because the forum routes only accepted letters in the address, so those pages returned "not found" and showed no form. Routes now accept hyphens. Every forum, empty or not, shows "Start a new post" for signed-in members and "No posts here yet. Be the first to start one!" when empty. Politics stays members-only. Reviewed by a Fable subagent (the named reviewer agent didn't load in this session).

## Dec 17: Live Swap Map card on Home
Austin asked for the map on the front page, small, below the fold, clickable to enlarge. Chose a card in "This week at the club" that links to the existing `/swap-map/` page rather than a modal: no new code path for the privacy rules, which stay in `/api/swap-map`. The mini map is `aria-hidden` and `inert` (pins are not tappable there); the card title is the one link.

## 2026-12-18 (Austin: build the request-flow features from Liese's answers) [Builder]
Built (migration 028, `src/server/senders.js`, `tests/request-flow.test.js`):
- **Directed Delivery** (Standard and Limited; A la Carte keeps "copy posted first"). The Order button now sends the request to the best sender, in this order: senders with a poor record (at least 5 finished sends and under 80% arrived well) go last; then nearer ZIP (gap between the first three digits, bands of 10, 30 and 100); then quicker answers (average hours to say yes or no over their last 20, bands of 24 and 48 hours); then the better record; then who posted first. Choosing a particular copy from "Who has it" still works. Distance is a rough ZIP3 gap, not miles: a ZIP-to-location table is the later upgrade. Military and missing ZIPs count as far.
- **Instant Credit.** On "Mark as mailed" (by hand or from the first USPS scan), the sender is credited right then (`instant_credit` ledger reason) if they have the switch on (default on, Bookshelf page), a live Printable Postage label exists for that request, and their sending record is good. Arrival then pays nothing more; a later loss does not take the credit back (the requester still gets theirs back, so PBS bears the credit); a late arrival does not pay twice. Nightly ledger check understands it. **Good sending record = at least 10 finished sends and at least 95% arrived with no problem** (a send is a request the sender said yes to; lost, sender-canceled, expired after the yes and problem reports count against). These numbers are the builder's guesses: asked in questions.md.
- **Adding books to a request** in its first hour (while the sender can't see it): "Add another book from X" on the requester's Member Card lists X's other free books. Each is its own request at normal cost, sharing the first request's hour (`bundle_id`), and the sender's Member Card shows them as one "asked for N books at once" block. Sender still answers each book. Not possible once the hour is over, for another member's book, or for a book the member already has open.
- **"X asked me to cancel this"** button for senders (requested or accepted, not mailed): works like staff's requestor cancel (request canceled, book stays on the shelf, credit, fee or Free Swap back, wish returns), and works even after the address was opened. If postage was printed, the confirm and the result tell the sender to ask the team for the postage refund; the label is not voided by the site (fraud rule).
Not done: the sender-side request email still isn't queued (so a bundle makes no extra emails); Directed Delivery isn't used when a Wish List offer picks a copy (offers still go oldest posted first).
Review fixes (Fable, round 1): a label can't be voided once it earned an Instant Credit or after "asked me to cancel" (`label_locked`; the team refunds those), so postage money can't be recovered while keeping the credit; "asked me to cancel" emails the requester instead of the sender (migration 152 replaces the email trigger); a personal message about one book of a bundle shows the whole bundle; the nightly check only allows an Instant Credit on mailed or lost requests; answer speed counts a request left to expire as 4 days; a sender with no record yet ranks just below a proven good one. Known and accepted: a credit can still be had for the cost of postage (about $4.55) if a requester never marks a book received; that is inherent to the rule and is in questions.md. Postage-label-less instant credit through the USPS scan path and 2-credit audio CDs are not separately tested.
