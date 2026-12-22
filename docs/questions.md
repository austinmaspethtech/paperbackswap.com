# Open questions

Updated overnight, Nov 25, 2026. Until each one is answered, the site shows a "To be confirmed" label or a "Coming later" note instead of guessing. Questions marked **(Liese/Richard)** are club-rule questions for Liese Schwarz and Richard Pickering, as club-rules.md says.

## Answered (Nov 25, by Austin)
- Prices: Standard $25, Limited $15 (30 fee-free, then 99¢), A la Carte 99¢ Swap Fee, 55¢ Printable Postage fee. Confirmed.
- Wish List limits 100 / 200 / 500. Confirmed.
- New-member bonus: post 10 or more books, get 2 free books. Confirmed.
- Kiosk credit prices: $5.00, or $4.85 each for 3+, 30 a month (club-rules.md).

## Answered by Liese (Dec 17, questions 1-14)
Her answers settle the earlier "to be confirmed" items on: Wish List order (date, no points; points are SwapaDVD), Not Now and offers, Limited's Free Swaps (they carry over), the Kiosk fee, gift certificates, printable postage, closing accounts and refunds, Welcome Credits, email defaults, and the registration promise. What was built, her proposals (not built) and the gaps are in `decisions.md` under 2026-12-17. A second email of answers is still to come.

- **Not Now once per book, and Hold.** Putting a wish on hold while an offer is open (or turning on Vacation Hold) withdraws the offer without using up Not Now, so a member can hold, un-hold and wait for the next copy. Is that OK, or should a hold during an open offer count as the one Not Now? (Builder: left as is.)

- **Late arrival and the Swap Fee (Liese).** When a book declared lost turns up and the member marks it received, the refunded Swap Fee or Free Swap currently stays refunded. Should it be taken back? (Builder: left as is.)
- **Day 26 in club time (Liese).** The system action date is counted in UTC days; for members in the US that is a few hours earlier than their local day 26. Is that fine?

## Club rules: research findings (Nov 25), not yet folded into the rules
Source: Austin's research notes from the live site's Help pages and forums. Status: **Sourced** = a Help page or moderator says so; **Estimated** or **Assumed** = the research says so itself; **⚠️ Conflict** = pages disagree, so Liese needs to check the admin backend. Nothing here changes the test site until Austin says so.

1. **Wish List order. Sourced, with one ⚠️.** First come, first served by the date the book was added; membership level changes only the limit (500/200/100), not your place. You move up when someone ahead receives the book, removes it or puts it on hold; you move down when someone ahead has an offer canceled or a book declared lost. ⚠️ An older forum post describes a daily points ranking. **Ask Richard: is it still live?** *Test site: matches (date order, labeled to be confirmed).*
2. **Who gets a newly posted copy. Sourced.** By default, an email and an exclusive 48-hour hold. Declining or not answering moves the wish to the **Reminder List**. "Not Now" keeps your place, but only once per book. With auto-request on and enough credits, the book is requested automatically with no email; without credits it becomes a normal 48-hour offer. *Test site differs: "Not now" keeps the wish indefinitely; there's no 48-hour hold, no Reminder List and no auto-request setting.*
3. **Free Swaps. Sourced.** Used automatically instead of PBS Money. Earned one per package mailed with Printable Postage. *Test site: matches on automatic use; earning isn't shown.*
4. **Limited's 30. Estimated.** Resets on the membership date, not January 1. Renewing gives 30 Free Swaps right away, and unused ones carry over. The free postage label runs on calendar quarters. *Test site differs: it counts "requests this year" rather than 30 Free Swaps that carry over.*
5. **Mailing deadline. ⚠️ Conflict.** 4 days (some pages say 5) to accept a request. "I can mail in the next 2 days" gives 5 more days to mark it mailed. A later mail-by date must be marked within 2 days after it. A missed deadline cancels the request with no credit. **Liese to confirm.** *Test site: "to be confirmed."*
6. **When the sender gets credit. Sourced.** On receipt by default. With Printable Postage and Instant Credit (needs a good sending record), on marking mailed. *Test site differs: always gives credit on "Mark as mailed."*
7. **Lost, canceled, poor condition. Mostly sourced.**
   - Lost: declared lost on day 26 after marking mailed (day 35 if either member is outside the contiguous US), and the requester's credit is returned. If it turns up later, the requester marks it received from the Transaction Archive and the sender gets credit. Taking back an Instant Credit is **Assumed** (the page cuts off).
   - Canceled after mailing: no credit to the sender; the requester may mark it received from the Archive, and needn't if they got two copies.
   - Poor condition: "received with a problem." The sender still gets credit, but a problem is recorded. The requester can ask for a refund and needn't return the book at their own cost. PBS doesn't settle individual cases; it steps in only when a sender shows a pattern. A wrong book isn't marked received.
   - *Test site: the Help troubleshooter says "to be confirmed" for all of these and could now give real answers.*
8. **Extra wishes after a smaller membership. Sourced.** Standard to Limited: the oldest 200 stay and the rest move to the Reminder List. Membership expiring: cut to 100, with the newest moving to the Reminder List. Renewing within 2 weeks restores every wish in its old place. *Test site differs: it keeps everything and blocks new wishes.*
9. **Directed Delivery, Multi-Copy Requesting, Box-O-Books.** Directed Delivery picks the closest available copy; Multi-Copy Requesting orders several copies at once (book clubs, classrooms). ⚠️ The pages disagree on whether these are Standard-only or Standard plus Limited. **Liese to confirm.** Box-O-Books: $8 a year, any membership; a box for a box, earning and costing no credits; either side can negotiate or decline; each mails their own box and both leave feedback. *Test site: Kiosk says "how it works: to be confirmed."*
10. **Also found:** the live Help Center still shows the old prices (49¢, $20/$12), the same problem as the landing page.

**Still open:** the points ranking (1), the mailing deadline (5), the Directed Delivery tier (9), Limited's reset date (4, estimated), and taking back an Instant Credit (7, assumed).

## Product questions for Austin
11. **Guests and the Wish List.** Should guests be able to start a Wish List before joining (competitive-comparison.md suggests yes)? If so, what limit, and does it carry over when they join?
12. **Sample reviews.** The book pages show short invented reviews, labeled Sample. Are you comfortable with that for a private prototype, given the "no AI-written reviews" rule? (They're placeholder text, not a feature.) The alternative is a "reviews will appear here" note.
13. **Book descriptions.** Answered Dec 16: descriptions come from Open Library, then Google Books (ISBNdb later), always credited, never AI-written. Still worth asking Daniel whether the old catalog has its own descriptions.
14. **The Amazon decision.** Amazon is left out of the test, as instructed. When you decide where it belongs later, the homepage has a natural spot below "The club in numbers."
15. **Menu.** The menu is Home, Find Books, My Wish List, My Member Card, Community, Help. The Bookshelf and Kiosk sit under My Member Card. Does that match how you want members to find posting?
16. **Dark mode.** Worth offering later, or not needed?

## Data
17. **Book catalog export.** Still to come. Save it as `data/catalog.csv` (format in `data/CATALOG-FORMAT.md`) and the site switches over without code changes.
18. **ISBNs in the sample catalog** were entered from memory. All 81 have valid check digits, but please run `node scripts/fetch-covers.mjs` on a computer with internet access. It stores the covers and lists any ISBN whose Open Library title doesn't match.
19. **Member activity export.** Not needed for the test (the Sample Member is invented). Only needed if you want real anonymized numbers on the Member Card or Honor Roll later.

## Added Dec 16, 2026 (rebuild)
20. **Book Journal** ($8/year in the Kiosk): what does it include? The Kiosk shows it as "to be confirmed."
21. **Swap Fee still 49¢ in practice?** The admin Revenue report shows Swap Fees averaging 49¢ in the last 30 days, though the confirmed price is 99¢.
22. **Founding year:** the site says "since 2004." The voice guide asks to confirm with Richard.
23. **Mailing deadline conflict resolved:** the admin Help Center (FAQ 257) says 4 days to respond; the "5 days" pages date from the Covid-era relaxed deadlines that ended May 17, 2023.
24. **Swap Fee refunds:** when a request is canceled or lost, is the 99¢ Swap Fee (or Free Swap) given back? The new ledger assumes not, for now.
25. **Wish List offers (Liese):** the server assumes (a) "Not Now" passes on this copy but keeps the wish and its place, once per book; (b) "Decline" takes the book off the Wish List; (c) an offer left unanswered for 48 hours keeps the wish; (d) a member who can't afford an auto-request gets a normal 48-hour offer; (e) a copy goes to each wisher at most once, then waits on the shelf. Which of these match the old site?
26. **Passwords:** sign-in is by emailed code for now. To keep members' existing passwords we need the old site's password-hash format from the member export (Daniel).
27. **Reviews in the export:** we need the old reviews and ratings (book, member, rating, text, date) in the member export (Daniel) so they carry over.
28. **Old URLs (Daniel):** the redirects from old paperbackswap.com addresses are a best guess (`src/server/redirects.js`). The old server's 200 most-visited URLs would confirm them before cutover.
29. **Box-O-Books and Book Journal details (Liese):** built from the Kiosk description (box for box, no credits, both leave feedback; the Journal as a private reading log). What did the old Book Journal actually include?
30. **PBS Market:** the 50¢ Kiosk fee is applied to each Market order (club-rules.md). Is that right, and who ships Market orders today?
31. **Problem books (Liese):** when a book arrives damaged or smelly, does the sender still earn the credit? Today's build says yes and lets staff give the requester a credit back.
32. **New-member bonus (Liese):** post 10 books for 2 Book Credits. Did the old site also give 2 Free Swaps? *Dec 16: reworked as Welcome Credits (2 credits, added after 10 books posted and a first book mailed and received). Liese: is that OK with the club's rules and the Help pages?*
33. **Giving causes (Austin):** which causes should be listed (schools, military, In Memory, Friends of PBS), and where do the credits go in practice?
34. **Daily Digest and offer emails (Liese):** were they on by default for new members on the old site?
35. **Requestor Conditions (Liese):** on the old site, could a sender decline a request without penalty when they couldn't meet the requester's conditions (smoke-free, pet-free)? Were there other conditions?
36. **Forums (Liese):** the old site had about 40 forums. We have 14. Which others matter most to members?
37. **The PaperBackSwap promise (Liese):** new members agree to five points when joining (`src/lib/agreement.js`): 18+ and US, only post books in hand and readable (no missing pages, water damage, strong odors, heavy markings), answer requests within 4 days, pay postage on books sent, mark books received and be kind. Does that match the old site's posting agreement? What did it say about book condition?
38. **Old passwords (Daniel, D2):** which format did the old site store passwords in (for example MD5, SHA-1, bcrypt, salted or not)? The new site checks it once at first sign-in, then re-hashes it.
39. **Closing an account (Liese):** on the old site, could a closing member get any credits or PBS Money back, or move them to a friend? The new site says they're not refunded.
40. **Rejoining (Liese):** when a closed member wants to come back, should staff reopen the old account (keeping their history and Wish List), as the new site assumes?
37. **Kiosk fee (Liese):** is the 50¢ Kiosk fee charged on memberships and gift certificates too, or only on credits, PBS Money and Market orders? The build charges it on every Kiosk purchase.
38. **Gift certificates (Liese):** the old Kiosk listed 5 and 10 credits and 1-year memberships. Did it also sell PBS Money gift certificates? The build offers $10–$100 of PBS Money as well. Did old ones expire?
39. **Printable Postage rules (Liese):** is the courtesy fee per calendar month (Standard) and calendar quarter (Limited)? Is the Free Swap per label earned by Limited and A la Carte only? Can a label be paid by card, or only from PBS Money?
40. **Renewals (Austin):** should memberships renew automatically (card on file), or stay "renew in the Kiosk" with reminders 30 and 7 days ahead, as built?
41. **Market orders by card:** the PBS Market still pays from PBS Money only (top up first). Should it take a card directly?
42. **Sales tax (Austin, accountant, Dina):** which Kiosk sales owe sales tax, and in which states? Likely candidates are physical PBS Market books, maybe memberships in some states; Book Credits and PBS Money top-ups are probably prepaid balances, not taxable sales. Stripe Tax can be switched on (`STRIPE_TAX`) once that's decided. Note that Market books are paid from PBS Money, so tax on them would be charged at the Market order, not in Stripe.
43. **Welcome back thank-you (Austin):** 1 Book Credit for each imported member with a current paid membership, on first sign-in. Is 1 right, and should it end on a date (for example 90 days after launch)? *Decided Dec 16: 1 credit, ending 90 days after launch (staff can change the date).*
44. **Our Story (Austin and Richard):** the Our Story page (`/our-story/`) has dashed placeholder boxes for how PaperBackSwap started (the year, where, why), the family behind it, and a timeline of milestones. Please send the words, and confirm the founding year before the site says "since 2004" anywhere.
45. **Thank-you notes (Liese):** is a 60-day window after a book arrives right for leaving the sender a note? Should staff read every note before it shows, or only reported ones (as built)?
P1. **Press contact (Austin):** who should reporters contact, and at which address? The old releases named Richard Pickering at press@paperbackswap.com. The new `/press/` page now shows press@paperbackswap.com. *Builder decided Dec 16, under Austin's go-ahead to decide for him: use the address from the releases. Austin can change it.*
P2. **Magazine covers and TV clips (Austin):** is PBS comfortable keeping the 4 cover scans and hosting the 11 TV clips on the new site (the old site has for years), or should we link out only? See `docs/features/press.md`. *Builder decided Dec 16, under Austin's go-ahead to decide for him: keep the covers as the old site shows them; the clips keep playing from the old site for now, and hosting them is a later decision. Names stay as the old site already shows them publicly.*
P3. **Photo caption (Austin):** who is in the photo on the Press page (holding a PBS mailer) and when was it taken? *Answered Dec 17 (Austin): it is his father, who started PBS over 20 years ago. The caption first read "PaperBackSwap’s founder with a PBS mailer"; then Austin asked for his name, so it reads "Richard Pickering, PaperBackSwap’s founder, with a PBS mailer". No date.*
P4. **Stock photos (Austin):** the old site offered stock photos for the press. Are there files to bring over?

46. **Books for Kids (Austin, Liese):** (a) Should members who mail children's books get anything back (a Stamp, a Book Credit), or is it pure giving? Built as pure giving with a thank-you email. (b) Is there a PBS hub address that can take boxes for schools, and who checks books before they go on? (c) Should PBS pay or help with postage (for example a free label from the Kiosk), or does the member pay, as built? (d) Does the old School Book Donation Program have a list of schools that should come over?
47. **Nicknames (Liese):** members can change their nickname on My Account. Since it's also a sign-in name and how members know each other, should changes be limited (for example once a year, or staff only)? And old-site nicknames that break today's rules (symbols, too long): keep them as they are, as built, or ask those members to choose a new one?
48. **Standing levels (Liese):** Friend of the Club 5 swaps / 3 people, Trusted Member 25 / 10, Senior Member 100 / 30 / 1 year, Distinguished Member 300 / 75 / 3 years ("people" = different established members who thanked you). Do these feel right? Should imported swap history count toward them (it does once imported)?
49. **Thank-you credit and mugs (Liese, Austin):** 1 credit a year for Distinguished Members, at most 10 a month, given by staff. Mugs for members of 10+ years. Right numbers? Who mails the mugs, and what's the mug budget?
50. **Home figures (Austin):** $82M, 656K+ and 10K+ came from the current site (Dec 16). After Daniel's import, should "Books available" and "Members" switch to live counts? How was $82M worked out, so it can be kept current?
51. **The club map and old history (Daniel, D-list):** the old site's map counted states from past swaps. Can the export include the requester's state at the time of each past swap, so members' maps and state Stamps carry over?
52. **Book Clubs (Liese):** six to start (Mystery, Romance, Classic Series, Historical Fiction, Science Fiction and Fantasy, Classics). Which others, and should each have a Tour Guide host?
- **Reminder schedule for a mailed book (Liese, Dec 20).** First reminder 14 days after the book is marked mailed (sure); more at day 21 and day 25 (Liese isn't sure, she will check). A requester not seen for 14 days gets "please log in" emails instead, same days. Still open: are 21 and 25 right? Does day 14 count the mailing day as day 1 (as the day-26 lost rule does)? Is 14 days unseen right? Should "Did it arrive?" reach members who turned swap emails off? One setting to change: `MAILED_REMINDERS` in `src/lib/rules.js`. The system still marks the book received on day 26 (35 outside the lower 48) for a requester who stays away; the builder's guess is that a reminder must have gone out at least 1.5 days before.
- **Instant (guaranteed) credit (Liese).** She described it (Printable Postage plus the feature enabled, good sending record). What counts as a good sending record, and how does a sender switch it on?
48. **Help Center re-check (Liese), Dec 16.** Rechecked against the public Help pages (help_item.php?id=1, 313, 45, 62, 459). Fixed: sign-in (nickname/email and password), Printable Postage (built), lost books (system marks lost on day 26/35; wished book returns to the Wish List in its old place, now built), canceled-after-mailing (mark "It arrived after all"), forums and messages by level, one account per person, the wrong "credit is released if they forget" line. Still to confirm: (a) if a requester never marks a book received, does the sender ever get the credit, or only via "lost"? (b) the old site held a new request for 1 hour before the sender saw it (a personal message skipped the wait). Do we want that? Not built. (c) the old site let a requester cancel until the sender printed the label; the new one allows it until the sender marks it mailed. (d) do Free Swaps still come from Printable Postage labels (one per package)? (e) Help page 313 says a lost book goes to the Reminder List instead when other copies are available; the new site always restores the wish.
49. **Terms, Privacy and posting rules (Austin, lawyer; Liese for posting) — C34 drafts at /terms/, /privacy/, /posting-rules/.** Needed: the legal company name and state, governing law, whether to keep any arbitration clause from the old terms, and whether closed accounts keep swap records (as drafted). Posting rules come from old Help page 451 (no ARCs, print-on-demand, magazines; no-ISBN books need 50+ pages): Liese to confirm, and say whether textbooks are allowed (the page doesn't say).
53. **Help Center grows (C27), Dec 16 — Liese to check.** Help now has 72 answers in 10 topics (`src/data/help.js`), written from the club rules in `src/lib/rules.js`, the posting rules (old Help page 451) and how the new site works. Please check: Wish List sizes (500 / 200 / 100), the courtesy postage fee (Standard monthly, Limited quarterly), renewals by hand with 30- and 7-day reminders, the Books for Kids limits (1–200 books, 3 open pledges), and which questions come in most (L5) so they go first in each topic.

## From Liese's fourth email (Dec 17)
- Which forums besides Current Affairs and Politics should be members-only (not visible to Google or guests)? Only that one is today.
- Books for Schools: the vetted school list lives on the old admin and needs checking (and the goal for each). Not read by Claude; Austin or Liese must supply it. Is $5 per Book Credit the right value toward a goal?
- Book Journal: anything else from the old journal (reading log, reviews)? Today it keeps the reading log plus location and lent-to.
- Politics: is it banned in other forums by moderators only, or does the posting agreement need a line? Added to the community rules text only.
- Books for Schools: what happens to gifts above a school's goal (carry to another school, or refund)? What if a school with gifts must be dropped (refund the givers)?
- Nicknames: after staff change one, should the old nickname stay reserved (fraud)?
- The Book Bazaar: may members sell books there? The rules text still says no selling or advertising.
- **Free Swaps expiry for imported members (Dec 18).** Imported Limited members keep their old Free Swaps until the first Limited year they buy here ends. Should the ones they came over with instead end on their old renewal date? Built the gentler version; Liese or Austin to confirm.

- **Request-flow numbers to confirm (Liese), Dec 18.** (a) Instant Credit: what counts as a "good sending record"? The site uses at least 10 finished sends and 95% arrived with no problem. Is the feature on or off for new senders (the site: on, sender can turn it off on My Bookshelf)? (b) Directed Delivery: how should "closest" and "fastest" be weighed? The site uses nearest ZIP first, then quicker answers, then record. Should it also pick for Wish List offers? (c) Adding books to a request: should the sender answer once for the whole group (the site: each book is answered separately)?
- Instant Credit risk (Dec 18): a sender can earn a credit for the cost of postage (about $4.55) if the requester never marks the book received. Is that acceptable, or should Instant Credit also need a delivered scan? (Liese/Austin)

## From the staff to-do list (Dec 21)
- **#17 Problem follow-up.** What should staff track after a "received with a problem" report: open, waiting on sender, waiting on requester, resolved, with who and when? Who is told at each change?
- **#18 Problem receipt and the Wish List.** When a book arrives with a problem, should the wish go back on the Wish List with its original date (as a lost book does)? Should the requester choose, and does the wish come back even if they keep the book?
- **#3 Several requests from one member.** Flag at request time (sender sees "3 requests from this member") or only when printing labels? Should the Wrapper or label print combine them into one parcel and one fee?
- **#9 Mail to a friend (3 parts).** What are the 3 emails (invite, reminder, thank-you when the friend joins)? What does the friend get, and what does the sender get?
- **#19 PBS Money and gift certificates.** The old list says PBS Money should buy anything in the Kiosk; Liese ruled gift certificates are card only (Dec 17). Which stands?
- **#9 Tell a Friend, before real invitations go out (Austin, Liese, lawyer).** (a) What do US commercial email rules require for an invitation (a working opt-out link, our postal address)? The opt-out link isn't built yet; real invitations stay off until it is and Austin says go (`TELL_A_FRIEND=yes`). (b) Is it OK to tell the inviter when a friend joins (it says only "a friend you invited")? (c) Should a brand-new member in review be able to invite?
- **#21 Box-O-Books shelves.** In the old Box-O-Books a Boxer had a bookshelf of books. Here a box is one listing with a description and a book count. Do you want a box to list its books (title, author) so they can be sorted by author then title?
- **#20 Red W.** Assumed it marks a TBR book that is also on your Wish List. Correct?
- **#1 Per-book hold.** Should a held copy stay visible but not requestable (like the old site), and should the Wish List skip it too?

## Active member regions (Dec 22)
- **R1. What counts as an "active" member?** Built as: account open and signed in within the last 90 days (`LIFE.activeMemberDays` in `src/lib/club-life.js`). Does the old Member Stat Tracker use the same rule (about 28,900 now)? Tell us and we change the one number.
- **R2. "Most active region this month"** is built as the region where the most books were finished (received) this month, by the receiver's home state, among regions of 25+ members. Members who left the swap map are left out. Is that what you want, or per member?
- **R3. Are the 11 regions right?** Taken from Austin's screenshot of the old Member Stat Tracker (Dec 22). Region names are ours (the screenshot has numbers only). Please confirm the groups and names.
