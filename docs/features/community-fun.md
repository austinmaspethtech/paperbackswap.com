# Welcome back, reactions, smilies, photos and Member Blogs

**Status:** Built (Dec 16, 2026, branch `claude/project-thread-1vy2o3`, migration 201). Asked for by Austin on Dec 16: bring existing members over with a thank-you, and make the community "fun, more interactive, book club-esque" while keeping the 2004 feel.

## Welcome back (members from the old site)
- Daniel's export is loaded by `scripts/import-legacy.mjs` (see `docs/import.md`). That already carries over each member's email, Book Credits, Free Swaps, PBS Money, membership, Bookshelf, Wish List (with place in line) and reviews. Nobody has to re-enter anything.
- The member just signs in with the email they've always used (an emailed code works even before old passwords can be checked). Joining with that email instead sends a "you're already a member" note, so nobody ends up with two accounts.
- **The first time an imported member signs in** they go to `/welcome-back/`, which lists what came over and what's new. They get:
  - the **Welcome Back** Stamp (every imported member), and
  - **1 Book Credit** if the import shows a current **paid** membership (Standard or Limited). A la Carte and lapsed members get the Stamp only.
- The credit ends **90 days after launch** (counted from the day the Sample data is cleared for the real import). Staff can set a different last day on the Staff Desk (logged). The Stamp never ends.
- Once per account, enforced in the ledger (`welcome_back`, unique). It shows in My History as "Welcome back thank-you". The amount is one number (`WELCOME_BACK` in `src/lib/community-fun.js`).
- Why it's safe: only accounts that already existed on the old site can get it, they can't be created on the new site, and the credit depends on paying status in the import. Cost: at most one credit per paying member, once.

## Emoji reactions
Six, on every forum post and review: 👍 Like, ❤️ Love it, 😂 Made me laugh, 😮 Wow, 😢 Sad, 📚 Adding it to my Wish List. Any signed-in member (A la Carte too, since reacting isn't posting), on anyone else's post or review (not your own). Toggle on and off; one of each per member. Screen readers hear the words. Reactions don't count toward Stamps (Helpful and Thank you do), so there's nothing to farm.

## Smilies (instead of an outside GIF service)
12 animated smilies drawn for PaperBackSwap in the club colors (`public/smilies/`): waving hello, hugging a book, happy dance, laughing, amazed, crying, thank you, applause, coffee and a book, up too late reading, book in the mail, heart. Pick them from "Add a smilie" under any reply box, or type `:wave:` and so on. They hold still for members who've asked their computer for less motion.

Why not GIPHY or Tenor: they need an account and key, send what members search for to an outside company, show their ads and branding, and even their "G" rating can't promise every GIF suits the club. Our own set is always family-friendly, private and fits the 2004 look. GIPHY could be added later as an option if Austin wants it.

## Photos in posts
- Up to 3 photos on any forum post (new topic or reply), 10 a day per member, with a short description for members who can't see them. The browser shrinks each to 1,200 pixels before upload.
- **Every member photo waits for the team.** Until approved, only the poster and staff see it (with a note saying so). The Staff Desk has "Photos waiting for a look" with Approve and Remove (a reason is needed to remove; both go in the staff log). Hiding a post hides its photos.
- The server takes out location, camera, date and comment details (EXIF, XMP, PNG text) from every photo before saving it, whatever sent it.
- Stored in the database for now (up to 600 KB each). Moving them to Cloudflare R2 is on the list with the book covers.

## Pictures on the spotlights
Book of the Day, Week and Month show the book's cover. Member of the Week shows their standing and Stamp count. Staff can add a picture to any chosen spotlight on the Staff Desk (with a description); for Member of the Week, only a photo the member sent in for it.

## Member Blogs
A new forum at the top of the list: each topic is a member's blog post (reading diaries, lists, favorites), replies are comments, and it gets reactions, smilies and photos like every forum. The Hot Topic spotlight already features the busiest one each week.

## Where it lives
`src/lib/community-fun.js` (rules), `src/server/community-fun.js`, `src/live/fun.js` (page pieces), `src/pages/welcome-back.astro`, migration `201_welcome_back_reactions_photos.sql`, `tests/community-fun.test.js` (9 tests), 3 more click-through checks.
