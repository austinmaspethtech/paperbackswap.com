# Decisions

What we chose for the New PBS test site, and why. Newest at the bottom.

## 2026-11-25: Plan approved (Austin)
- **Stack:** Astro for plain, fast pages that can be built from spreadsheet data. Hosting on Cloudflare Pages (free at this size). Tests use Vitest.
- **Privacy:** Cloudflare Access with emailed one-time codes, for an email list Austin will supply. No password is stored anywhere in the code. Every page carries a "noindex, nofollow" tag, a robots.txt blocks every search engine, and a `_headers` file sends the same "don't index" message for every file, including images.
- **Accounts:** GitHub and Cloudflare accounts in PBS's name with a company email, created by Austin. Nothing gets connected until the builder says it's ready and walks him through it.
- **Exception to "use only /data": made-up community content.** Austin approved invented sample forum posts, Hidden Gems and an Honor Roll. Each one is labeled "Sample" and uses invented names only, never real members. This is the only content not taken from /data.
- **Wish-list order:** first come, first served, shown as a "To be confirmed" placeholder until the club confirms the rule (see QUESTIONS.md).
- **Book covers:** taken from Open Library by ISBN, saved with the site when it's built rather than fetched on every visit. Books with no cover get a designed placeholder.
- **Guest browsing:** anyone can browse, search and start a wish list without signing in. It's part of the browse-and-search step.
- **Sample Member:** a switcher for Standard, Limited and A la Carte, defaulting to Standard.
- **Source files:** only CLAUDE.md, the three docs and any data files Austin adds. The projection spreadsheet and the zip were removed from the project and are not used. Any file that looks like financials or personal member information won't be opened, and Austin will be told about it.

## 2026-11-25: Step 1, Foundations
- **Look:** a well-kept card catalog. Cream paper (#fbf7ee), library green (#1f4d3a) for headings and the menu, and a date-stamp red (#9e2b25) used sparingly for highlights and "to be confirmed." This follows the paper-and-ink direction in the brand notes.
- **Type:** Source Serif 4 for headings, as the brand notes welcome a classic serif. Atkinson Hyperlegible for body text: it was designed by the Braille Institute for readers with low vision. Both fonts are bundled with the site, so nothing loads from Google. Body text is 19px on desktop and 18px on phones, larger than most sites.
- **Navigation:** five big buttons that are always visible, with no hidden "hamburger" menu, so older members never have to hunt for it. On a phone they sit in two columns.
- **Light theme only** for now, tuned for high contrast. A dark mode is easy to add later if members want it.
- **Three labels**, used the same way everywhere: "Sample" for made-up content, "To be confirmed" for unconfirmed club rules, "Coming later" for things deliberately left out (payments, postage, labels, email).
- **Test-site banner** across the top of every page, so nobody mistakes this for the real site.
- **Membership rules** sit in one file (`src/lib/membership.js`), taken from club-rules.md, with tests. Rules marked TO CONFIRM carry a flag, so pages can't present them as settled.
- **Sample Member's membership** is remembered in the viewer's own browser only. A la Carte shows a labeled ad space and the 49¢ Swap Fee.
- **Checks on every step:** the automated WCAG 2.1 AA scan (axe), no sideways scrolling on a phone, a "noindex" tag on every page, and no script errors. These run with `scripts/check-pages.py`.
- **Chat previews:** `npm run preview` makes a copy of the site with links that work inside a private claude.ai preview. The real site uses the normal build.
- **Copy:** dropped "since 2004" from the header because the founding year isn't in our docs. Uses American spelling.

## 2026-11-25: Austin's Foundations review and new docs
- **New docs:** overnight-work-order.md and current-site.md were added; club-rules.md, brand-notes.md and competitive-comparison.md were updated. When they conflict: work order, then current-site.md, then club-rules.md, then CLAUDE.md. The repository's `docs/README.md` points to the project copies (the stale copies were removed).
- **Prices confirmed** (Austin, Nov 25): Standard $25 a year, Limited $15 a year (30 fee-free requests, then 99¢ each), A la Carte no annual fee (99¢ Swap Fee per request or a Free Swap), 55¢ Printable Postage fee. Standard members get one Printable Postage fee waived a month; Limited members one a quarter. No "to confirm" labels on these.
- **Confirmed:** Wish List limits 100 (A la Carte), 200 (Limited), 500 (Standard). New-member bonus: post 10 or more books and get 2 free books.
- **Copy counts:** only Standard members see how many copies are available (club-rules.md). Everyone else sees "available now" or "on Wish Lists only."

## 2026-11-25: Step 0, Foundations fixes (overnight)
- **Main menu is six buttons:** Home, Find Books, My Wish List, My Library Card, Community, Help. The work order needs Community and Help pages, and current-site.md suggests this menu. Your First Week moves to the homepage and the Library Card. Six buttons make an even grid of three columns by two rows on a phone.
- **Phones:** shorter labels ("Wish List," "Library Card"), a one-line test banner and no tagline under the logo. The greeting now shows on the first screen.
- **Search box in the header on every page.** It also remembers the search in the browser tab, so it works in the chat preview.
- **The Sample Member switcher moved into the dark test banner**, so it reads as a test control rather than part of the club's design. It also offers "Guest (not a member)," to show guest browsing.
- **robots.txt** was already in the site. It's now also included in the chat preview.
- **"How swapping works"** has five steps using the club's words (Bookshelf, wrapper, Printable Postage), including "you pay postage on books you send" and "books you receive come postage-paid."

## 2026-11-25: Steps 1 and 2, Find Books and the book page (overnight)
- **Sample catalog: 81 real, well-known books** (work order), chosen from the genres members tag most: romance, historical fiction, mystery and thriller, cozy mysteries, fantasy, Christian fiction, science fiction, classics, children's, cookbooks, biography. It includes large-print editions, audio CDs and series (Outlander, Gamache, The Lord of the Rings, Harry Potter: books 1 to 3). Titles, authors and ISBNs are real. Copies, wishes, ratings and posting dates are sample figures.
- **ISBNs were entered from memory.** All 81 pass the ISBN check-digit test, but an ISBN can be valid and still belong to a different edition. `scripts/fetch-covers.mjs` checks each one against Open Library's records and lists any mismatches.
- **The real catalog drops in without code changes.** Save it as `data/catalog.csv` (columns in `data/CATALOG-FORMAT.md`) and the site uses it instead of the sample. The "Sample" notes about the catalog disappear automatically.
- **Covers:** the overnight build machine can't reach Open Library (its network blocks the site), so every book shows the designed cloth-bound placeholder tonight. `scripts/fetch-covers.mjs` downloads covers once into `public/covers/`, and the pages use them automatically. It hasn't been run yet.
- **No book descriptions.** Writing blurbs would mean AI-written summaries (hard limit 5). A real catalog field for publisher descriptions could be shown later.
- **Search** matches title, author, ISBN (10 or 13, with or without dashes) and keywords (genre, series, format, "large print"). Every word must match somewhere; title and author matches rank first. Capitals and accents are ignored ("bronte" finds Brontë).
- **Filters** combine: any number of genres, any formats, large print only, available now only, posted this week. A "Start over" button sits beside the results, so clearing a search is always one tap.
- **"More search options"** (advanced search and saved searches) shows a Coming later note. Award winners and the tag cloud: Coming later.
- **Favorite genres:** the Sample Member's are Historical Fiction, Cozy Mystery and Romance. Shown to members only.
- **Guests** can browse, search and wish. Their Wish List stays in the browser, with a friendly "join the club to keep your list" note. Guests can't order.
- **Ordering is simulated.** "Order This Book" first shows what would happen (who would mail it, the credits and fees it would use, what's left), then asks "Order it (test only)." Confirming updates the Sample Member's credits, Free Swaps, PBS Money and yearly request count. Audio CDs use 2 credits.
- **Free Swaps are used automatically** when a Swap Fee is due and the member has one (A la Carte, and Limited after 30 requests). Swap Fees come out of PBS Money. club-rules.md doesn't say whether members choose; logged in QUESTIONS.md.
- **Copy counts:** only Standard sees "9 copies available." Others see "Available now," with a small note that Standard members can see the count.
- **Showing people:** each book page names sample members whose Bookshelf holds it, sample members waiting for it, sample reviews with "helpful" counts, and one copy's journey.
- **A well-traveled copy on every book page.** Three books have hand-written routes (The Help, Outlander, Still Life); every other book gets a route built the same way every time from the sample cast. Miles are straight-line distances between members' towns. "Order this copy: become owner #N" is Coming later.
- **"Members who wished for this also wished for…"** is a plain count of which books share the same sample Wish Lists. No AI.
- **Sample reviews** are short placeholder texts written for the test and labeled Sample. They stand in for real member reviews and are not a feature that writes reviews.

## 2026-11-25: Step 3, Wish List and Club Wish List (overnight)
- **Place in line:** first come, first served, shown with a "To be confirmed" label, as Austin approved. Each sample book has a waiting line whose join dates are spread over four years, and the same book always gets the same line. A new wish goes to the end of it.
- **A wished-for book with a copy available** shows "Available now. Order it" rather than a place in line. Under a first-come line, a free copy wouldn't sit unclaimed while people wait. Three of the Sample Member's wished-for books (Lessons in Chemistry, Beach Read, Rebecca) were set to no free copies, so the line shows clearly.
- **Limits** (100 / 200 / 500) show as "9 of 500 wishes" with a thin bar. A gentle note appears once within 10% of the limit (at least 5 places). A full list asks you to remove a wish first.
- **Going over the limit after switching to a smaller membership:** wishes are kept, but no new ones can be added until you're under the limit. That's a placeholder; club-rules.md doesn't say. Logged in QUESTIONS.md.
- **Wish Granted moment:** a calm, framed notice ("A wish granted: Dragonfly in Amber is ready for you") with "Order it now" and "Not now." "Not now" keeps the wish. A test-only button grants another wish, so Austin can see it again.
- **Club Wish List:** the 12 books with the most members waiting per free copy. "I have this book: post it" puts it on the Bookshelf, and the first member in line (Sample) requests it at once, matching current-site.md's "post and mail one to earn a credit right away." It flags books the Sample Member has read ("Still have your copy?").

## 2026-11-25: Step 4, My Library Card (overnight)
- **Styled like a real library card:** cream ruled card with a red edge, the club name in serif, the member's name, member since, membership (follows the switcher) and badges (gold or blue key, Printable Postage flag, years in the club). The Sample Member is "Margaret E." of Hendersonville, NC, member since 2009 (invented).
- **The greeting changes with what's going on:** "Welcome back, Margaret. 1 book is ready for you to mail and 1 wish is ready for you."
- **Balances:** Book Credits, PBS Money, Free Swaps, books on the Bookshelf, books sent, books received and Wishes Granted. Below them, one line explains Swap Fees for the chosen membership (Limited: "27 of your 30 fee-free requests used this year").
- **"Mark as mailed"** earns the credit (2 for audio CDs) and counts a book sent. **"Mark as received"** counts a book received, and a book that came off the Wish List also counts as a Wish Granted. When the sender's credit is released is shown as "To be confirmed" (club-rules.md). Printing the wrapper: Coming later. The mailing deadline: To be confirmed.
- **The Message from the Librarian** is built from her real situation: a request to mail, a wish ready, out of credits, Vacation Hold on.
- **Settings use plain on/off switches**, never "I DO NOT WANT" boxes: four email choices, Vacation Hold (simulated), Requestor Conditions (smoke-free, pet-free, a short note) and up to 3 favorite genres, which now drive "Your favorite genres" on Find Books. Changes save immediately in the browser.
- **Records** (Transaction Archive, receipts, registries, Transfer Credits, referrals, club communications) are grouped under one heading, marked Coming later.
- **Guests** see a note explaining that members get a Library Card, with the sample shown below it.
- A test-only button puts the Sample Member back to her starting point.

## 2026-11-25: Step 5, Post books / My Bookshelf (overnight)
- **Post one ISBN or up to 20 at once** (one per line, or separated by commas or spaces). Each is looked up in the sample catalog. A mistyped ISBN gets a kind, specific message ("doesn't look quite right," "has 5 digits; an ISBN has 10 or 13"). A real ISBN that isn't in the sample catalog says so and points to manual entry (Coming later). More than 20 at once is refused politely.
- **The Golden Book Rule is a five-line checklist** written as a promise to the next reader. All five boxes must be ticked before posting.
- **The posting promise** is a friendly paragraph marked "Draft wording." It's agreed once. The Sample Member agreed years ago, so it shows folded away. The mailing time it mentions is "to be confirmed."
- **The Bookshelf list** shows each posted book, when it was posted, how many members are waiting, and "Requested by …, mail it" where relevant. "Take off shelf" removes a book. A Vacation Hold banner appears when the hold is on.
- **The new-member bonus line** ("post 10 or more books and we'll give you 2 free books. You have 7 so far") stays visible, since this is where members earn it.
- **"Books members are waiting for"** sits under the Bookshelf, linking to the Club Wish List.
- **The Bookshelf lives under My Library Card** in the menu (current-site.md puts account features there). It's reached from the Library Card, the homepage and Your First Week.

## 2026-11-25: Step 6, Community (overnight)
- **25 invented members** (current-site.md and work order): warm, ordinary names shown as first name plus last initial, invented usernames, real US towns, member-since years from 2008 to 2022, and badges from the real legend. Each is labeled "Sample." The cast includes an RV traveler, a homeschooling dad, a military address, Tour Guides and a game moderator, reflecting the testimonial themes.
- **Forums front page:** the 8 active forums named in current-site.md first (Club Members' Thoughts, Games, Historical Fiction, Mystery & Thrillers, Love & Romance, Hidden Gems, Random Acts of Kindness, Questions about PBS), each with sample topic and post counts and its latest post. Six quieter forums are folded under "More forums." Only the one sample thread opens; other forums and topics are Coming later.
- **The sample thread** ("What are you reading this week?") has six posts, each with a member card: name, username, town, member since, post count and badges. Standard and Limited members can type a reply, which appears on the page only (nothing is saved). A la Carte members and guests see a gentle "posting is part of a Standard or Limited membership; you're very welcome to read along."
- **Forum rules box** keeps the meaning of the club's rules in friendlier words, and appears on the forums page and the thread.
- **Hidden Gems:** five member picks with the member's own short note. **Book Lists:** four hand-picked lists (Where to start in Fantasy; Cozy mysteries for a rainy week; 1001 Books to Read Before You Die: the ones on PBS; Books for the homeschool shelf), each with its own page of books, votes, watchers and contributors. Voting and adding books: Coming later.
- **Honor Roll (November 2026):** Member of the Month with a warm note, the top 5 swappers by books mailed, and the top 3 reviewers by helpful votes. Past months: Coming later.
- **"What do badges mean?"** lists every badge from current-site.md's legend, grouped as Membership, Giving, Volunteers and Other, and credits volunteers' work.
- **One member event:** the Holiday Card Swap sign-ups.

## 2026-11-25: Step 7, the homepage (overnight)
- **In the work order's order:** greeting and search, "Waiting for you," How it works, Just posted, What members are talking about, Hidden Gems and one Book List, a well-traveled copy, this month's Honor Roll with Member of the Month, three testimonials, and the club in numbers.
- **The greeting is personal and plain:** "Welcome back, Margaret. 2 things are waiting for you." Below it: a wish granted, a book to mail, books on the way. Guests see "Welcome to PaperBackSwap" and a one-line welcome instead. On a phone, the greeting, search and "Waiting for you" all fit on the first screen (checked automatically).
- **How it works is four steps** with simple line drawings (bookshelf, mailbox, library card, open book): post, mail (you pay postage), earn a credit, order (comes postage-paid). The Wish List and the "post 10, get 2 free" bonus sit in one line below.
- **Just posted is a sideways row** with Previous/Next buttons and arrow-key support, so it doesn't make the page endlessly long.
- **The well-traveled copy** is The Help: 13 sample owners, Savannah to Hood River, with the route shown as a line of towns.
- **Testimonials** cover the work order's themes: the joy of the mail (an RV traveler), a good home for a late wife's books, and friendship. Saving money is mentioned only in passing; brand-notes.md says not to lead with it.
- **"The club in numbers"** uses the public Pulse figures, labeled "Sample figures," with the real-looking count of books available (562,555) instead of the live site's "0 available books" bug.
- **Left out, as the work order says:** the Amazon carousel, "Want fewer ads?" buttons and the membership interstitial page. A la Carte members and guests see one calm, labeled ad space.
- **Footer** now has a quote about books ("A room without books is like a body without a soul," attributed to Cicero, public domain), a Kiosk link, and PBS Blog, Newsletter Archive and PBS Market marked Coming later.

## 2026-11-25: Steps 8 to 11 (overnight)
- **Your First Week:** five items (post 5 books, make 10 wishes, say hello, read the Golden Book Rule, set Requestor Conditions). Each ticks itself off from the Sample Member's account: replying in the sample thread counts as "hello," and ticking the rule on the Bookshelf counts too. Progress reads "3 of 5 done. There's no rush." There are no percentages or streaks. The Tour Guide is Ida S. (Sample), with a short welcome and "Send Ida a message" (Coming later).
- **Help:** a searchable list of 12 short questions in 6 topics. Every answer uses only club-rules.md, and answers the rules don't settle (mailing time, line order) say "To be confirmed." The "Choose your problem" troubleshooter has 6 paths from current-site.md's most common problems. Each gives kind, practical steps and **does not invent policy**: what happens to credits for lost, canceled or damaged books is marked "To be confirmed." Ask the Librarian and Live Help: Coming later.
- **Import mock-up:** marked "Design only. Not working yet." in a red band at the top. Four steps: how to download from Goodreads or StoryGraph, add the file (disabled), check what was found (8 matched, 3 "didn't match" with plain reasons: no ISBN, an e-book edition, more than one edition), and choose where to-read books go (Wish List or TBR Pile; "read" goes to Books I've Read). The export instructions for the two other sites are from memory, with a note that their menu names may change.
- **Kiosk:** memberships ($25 / $15 / no annual fee), Book Credits ($5.00 each for 1 or 2, $4.85 each for 3 or more, up to 30 a month, plus the flat 50¢ Kiosk fee) with a small calculator, PBS Money, Box-O-Books ($8 a year, details to be confirmed), gift certificates ($24.25 and $48.50) and PBS Market (Coming later). Every Buy button says "Coming later. No purchases on the test site." Unit tests cover the credit prices, the fee and the monthly limit.
- **PBS Money amounts** aren't given in club-rules.md, so the Kiosk shows no PBS Money prices.

## 2026-11-25: Step 12, polish and checks (overnight)
- **Vocabulary:** member-facing text uses the club's words. "Account" became "Library Card." The Printable Postage badge now reads "Uses Printable Postage." "Transaction Archive" stays, because it's an existing PBS feature name.
- **Privacy:** every person name on the built pages is either from the invented 25-member cast or a published book author. No names from the docs (club owners, staff) appear on any page.
- **Accessibility:** the automated WCAG 2.1 A/AA scan (axe) passes on every page, including all 81 book pages, at phone (390 px) and desktop width. Fixed overnight: menu labels hidden from screen readers on phones, button names that didn't match their visible words, and star ratings with an unreadable label. Every page has a skip link, a visible thick focus outline, 44 px or larger tap targets, and no sideways scrolling.
- **Links:** an automatic check confirms all 2,848 links and images on the built site point to real pages.
- **Private:** every page has the noindex tag; robots.txt disallows everything; a `_headers` file adds the same instruction for Cloudflare. Nothing was deployed or published to the internet.
- **Repeatable checks:** `npm test` (57 unit tests), `scripts/check-flows.py` (93 browser checks), `scripts/check-pages.py` (accessibility, layout, noindex) and `scripts/check-links.py`.

## 2026-12-16: Rebuild (Austin approved)
- **Rebuilt from the reference docs** in `austinmaspethtech/paperbackswap.com`, because the overnight build's code was lost.
- **Look follows design.md v1.1**, not the overnight build's green and serif. Body text is 18px (design.md's minimum is 17) for older members.
- **Small Stamps use the `link` blue for text** (6.9:1 on yellow-soft) because `brand-blue` small text on yellow-soft is only 4.16:1. The border stays `brand-blue`. The big Wish Granted stamp is large text, so `brand-blue` is fine there.
- **Sample catalog of 20 books.** 14 are real "most wished for" titles from the admin's Wish List report (book facts only), with their editions grouped (Theo of Golden has 3 ISBNs). Waiting counts and copy counts are invented samples.
- **Sender credit on receipt** (club default). "Mailed" no longer gives a credit right away, unlike the overnight build.
- **"To be confirmed" uses muted ink, not red.** Red is only for real errors.
- **Badges became Stamps**, per the voice guide.
- **Sample reviews were not recreated.** Book pages say "Member reviews will appear here."
- **Payments and postage placeholders:** Stripe and EasyPost in test mode, behind `src/lib/providers.js`. Not connected; no accounts or keys.
- **Footer line** is an original line, not a quotation.

## 2026-12-16: Production, not a test site (Austin)
- **New PBS replaces paperbackswap.com.** Austin chose "new stack, fully replace": Astro on Cloudflare, managed Postgres, Stripe, EasyPost, Postmark.
- **A ledger, not stored balances.** Every credit, Free Swap and cent is an entry; balances are sums. Makes the $123K of member money auditable and the migration checkable.
- **Home addresses in their own table**, so most queries never touch them.
- **Swap Fees are not refunded when a request is canceled** (to be confirmed with Liese; added to QUESTIONS.md).
