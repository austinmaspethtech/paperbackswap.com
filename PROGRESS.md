# Progress (overnight build, Nov 25, 2026)

Follows overnight-work-order.md, Steps 0 to 13. One paragraph per finished step.

## Step 0: Foundations fixes (done)
Prices now match the confirmed list (Standard $25, Limited $15, 99¢ Swap Fee, 55¢ Printable Postage fee), with no "to confirm" labels on them. Wish List limits 100/200/500 and the "post 10, get 2 free" bonus show as confirmed. A search box sits in the header of every page. The menu is now six buttons that fit in two rows on a phone, so the greeting shows on the first screen. "How swapping works" says who pays postage, and robots.txt is in place. Checks: no "$20," "$12" or "49¢" anywhere; 7 tests pass; the accessibility scan is clean on every page at phone and desktop width.

## Step 1: Browse and search (done)
Find Books searches the 81-book sample catalog by title, author, ISBN (with or without dashes) and keyword, and gives friendly tips when nothing matches. Filters for genre, format, large print, "available now" and "posted this week" combine. A "Start over" button clears everything. When no search is active, the page shows "Your favorite genres" (members only), "Just posted," "Most wished for" (top 10) and "Browse by genre." The header search on every page lands on the results. "More search options" is a Coming later note. Checks: 11 search and filter flows pass in a phone-sized browser, and the unit tests cover every search field.

## Step 2: The book page (done)
81 book pages, each with: cover (designed placeholder until covers can be downloaded), title, author, star rating, series note with a link to the previous book, ISBNs, format and genre. "Order This Book" is simulated: it shows what would happen and the credits it would use, then updates the Sample Member's balances. "+ Wish List" shows your place in line, and "+ TBR Pile" works; Tag and Note are Coming later. Also: the copy count (Standard only), sample members holding and waiting for the book, sample reviews, a well-traveled copy with miles and "become owner #N," and "Members who wished for this also wished for…" Checks: ordering takes 1 credit (2 for audio CDs) in the browser, guests can't order but can wish, Limited doesn't see counts, and A la Carte sees the Free Swap. 48 unit tests pass.

## Step 3: Wish List and Club Wish List (done)
My Wish List shows each wish oldest first: cover, title, the date wished for, and your place in line, or "Available now" with an Order link. It also shows a "9 of 500" count with a gentle near-limit note that changes with the membership switcher (100/200/500), Remove buttons and a warm "A wish granted" notice with "Order it now." A test-only button grants another wish. The Club Wish List shows books members are waiting for; posting one adds it to the Bookshelf and a sample member requests it straight away. Checks: unit tests cover first-come order, ties, a new wish at the end of the line, limits for all three memberships, the near-limit note and freeing a place by removing a wish. In the browser: removing, ordering a granted wish, the A la Carte limit and posting from the Club Wish List all work. 

## Step 4: My Library Card (done)
A library-card style header with name, member since, membership and badges. A greeting that says what's waiting. Seven balances. A Message from the Librarian built from her situation. "Books to mail" with "Mark as mailed" (earns a credit). "On the way to you" with "Mark as received" (stamps the card, counts Wishes Granted). TBR Pile and Books I've Read, with "Mark as read." A membership comparison with her current one highlighted. Settings with on/off switches, Vacation Hold, Requestor Conditions and favorite genres. Records marked Coming later. Checks: 2 new unit tests (49 in all). 13 browser checks pass, covering mailing, receiving, the Vacation Hold message, favorite genres carrying over to Find Books, Limited's request count, the highlighted membership and resetting. 

## Step 5: Post books (done)
My Bookshelf: post one or up to 20 ISBNs with a lookup against the sample catalog. The Golden Book Rule is a checklist that must be ticked first, and the posting promise is shown in friendly "Draft wording." The page also has the list of posted books (with "Take off shelf" and requested-by notes), the new-member bonus line, "Books members are waiting for," and Coming later notes for file upload and manual entry. Checks: 3 new unit tests for reading lists of ISBNs (52 in all). In the browser: posting is blocked until the Golden Book Rule is ticked, single and multiple posting work, and the kind messages appear for mistyped, unknown and too many ISBNs. 

## Step 6: Community (done)
New pages: the forums front page (active forums first, quieter ones folded away, what members are talking about, the Holiday Card Swap event, the rules box), one sample thread with member cards and a working test-only reply box, Hidden Gems, Book Lists (an index and 4 list pages), the Honor Roll and "What do badges mean?". Every name and post is invented and labeled "Sample." Checks: 10 browser checks pass, including that members can reply, A la Carte sees the gentle "join to post" note instead, and every community page opens. Accessibility scan clean.

## Step 7: The homepage (done)
The front door now leads with a personal greeting, a big search box and "Waiting for you." Then come four-step How it works with line drawings, a Just posted row, forum topics, Hidden Gems, a Book List, a well-traveled copy, the Honor Roll with Member of the Month, three member testimonials and the club in numbers. No Amazon, no "Want fewer ads?" and no interstitial. Footer gained a book quote. Checks: 17 browser checks, including the first-screen fit on a 390-pixel-wide phone, all ten sections present, homepage search, the guest greeting and no Amazon anywhere. Accessibility scan clean.

## Step 8: Your First Week (done)
A five-item checklist that ticks itself off from the Sample Member's account (saying hello in the sample thread counts), a Tour Guide's welcome with "Send a message" (Coming later), and gentle progress ("3 of 5 done. There's no rush."). Checks: the browser confirms that saying hello ticks the item.

## Step 9: Help (done)
A searchable Help Center with topic buttons and 12 short answers that stick to the club rules. The "Choose your problem" troubleshooter has 6 paths, with unsettled policies marked "To be confirmed." Ask the Librarian and Live Help are Coming later. Checks: search filters answers, the no-answer message shows, and the troubleshooter opens a path.

## Step 10: Import your to-read list (done, design only)
A clearly marked design-only page: how to download your list, an upload area (disabled), what matched and what didn't (with plain reasons), and where books go. Checks: the "Design only" band and the three unmatched books show.

## Step 11: Kiosk (done)
A sample pricing page with memberships, Book Credits (with a calculator: $5.00 / $4.85 for 3+, 30 a month, 50¢ fee), PBS Money, Box-O-Books, gift certificates and PBS Market (Coming later). Every Buy button says "Coming later." Checks: 5 new unit tests (57 in all), and the calculator shows $15.05 for 3 credits and refuses 31.

## Step 12: Polish and checks (done)
A vocabulary pass (no tech jargon; "Library Card," not "account"). A privacy pass (only invented members and published authors). The accessibility scan now passes on every page, all 81 book pages included, at phone and desktop width; three issues were found and fixed along the way. 2,848 links checked with none broken. noindex is on every page and robots.txt blocks everything. Final results: 57 unit tests, 93 browser flow checks, 0 accessibility problems, 0 broken links.

## Step 13: The morning report (done)
The full site was rebuilt and every check rerun (57 unit tests, 93 browser checks, accessibility on all pages, 2,848 links). The preview was published to the same private chat page as Foundations, the zip was made, and MORNING-REPORT.md was written. **Where things stand:** all steps in the work order are finished. Next steps are in MORNING-REPORT.md, section 6.

# Rebuild (Dec 16, 2026)

The overnight build's code was lost, so the test site was rebuilt in this repo, with Austin's approval.

## R1: Foundations (done)
Astro project, one theme file with the design.md tokens, the Classic header (yellow strip with the horizontal logo, glossy blue nav that folds into one Menu button on phones), cream panels with yellow borders, Trebuchet type, 18px body text, noindex on every page and a robots.txt that blocks everything. A "Viewing as" switcher (Standard, Limited, A la Carte, Guest) sits in a thin band at the top.

## R2: Rules engine and tests (done)
`src/lib/rules.js` holds prices ($25/$15, 99¢ Swap Fee, 55¢ Printable Postage fee, $5 or $4.85 credits, 30 a month), wish-list limits, the confirmed deadlines (4 days to respond, mail-by 5 days after accepting, 2 more to mark mailed, 48-hour offers, lost after 26 or 35 days), wish-list order, Free Swaps and ISBN checks. 22 unit tests.

## R3: Pages (done)
Home, Find Books (search plus genre, format and "available now"), 20 book pages, My Wish List with place in line, the Wish Granted moment (the blue stamp on the yellow Library Card), My Library Card (balances, Stamps, Mailed and Mark as received, membership comparison), My Bookshelf (Golden Book Rule, posting by ISBN with kind messages), Kiosk (credit calculator), Community, Help, Your First Week, Import (design only) and a not-found page. Copy follows the Librarian voice guide.

## R4: Checks (done)
`npm run check` builds and checks 32 pages: noindex, robots.txt, 490 internal links, alt text, labels, one h1 per page, and 14 theme color pairs for AA contrast. Not yet done: an automated axe scan and click-through browser checks (no browser available in this build environment), and testing with real older members.

## B1: Production back end, step 1 (done, Dec 16)
Austin chose to fully replace the old system. Added `docs/architecture.md` (stack, request lifecycle, ledger, cutover plan), the Postgres schema in `db/migrations/001_core.sql` (members, addresses kept separate, memberships, works and editions, Bookshelf copies, wishes, requests, and a ledger of every credit, Free Swap and cent), and `src/lib/ledger.js` with 15 tests: holding credits on request, paying the sender on receipt, returning credits on cancel, expiry or loss, Swap Fees and Free Swaps, deadlines, and a migration check that old and new balances match to the cent. 37 unit tests in all.
