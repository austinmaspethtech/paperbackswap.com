# Good morning, Austin: the New PBS test site is ready to click through

**All 14 steps of the work order (0 to 13) are done.** Nothing was deployed, no accounts were created, and nothing touched PaperBackSwap's real systems.

## 1. Where to find it
- **Preview:** the private "New PBS test site (overnight build)" page in this chat. It's the same link as last night's Foundations preview, now updated. Only you can see it.
- **Zip:** `new-pbs-test-site.zip`, also in this chat. It has the built site (the `site/` folder, ready for Cloudflare later) and the full project with DECISIONS.md, QUESTIONS.md and PROGRESS.md.
- **Two notes on the preview:**
  - Your clicks (orders, wishes, posts) are remembered only in your browser. The "Test only: put the Sample Member back to the start" button at the bottom of My Library Card resets them.
  - Book covers are designed placeholders. The build machine couldn't reach Open Library overnight (see Decisions).

## 2. A 10-minute tour
1. **Homepage on your phone.** "Welcome back, Margaret. 2 things are waiting for you." The greeting, search box and "Waiting for you" all fit on the first screen. Scroll slowly: How it works, Just posted, forum talk, Hidden Gems, a Book List, a well-traveled copy (The Help, 13 owners, about 6,700 miles), the Honor Roll, three member stories, the club in numbers.
2. **Search.** Type `penny` in the header search. Then tap "Narrow it down," pick Historical Fiction and Audio CD, and watch the filters combine. Tap "Start over."
3. **A book page.** Open *Outlander*: the series note, who has a copy and who's waiting (Sample), reviews, and the copy's journey. Tap **Order This Book**. It shows exactly what would happen and the credit it uses, then lets you "Order it (test only)."
4. **Switch membership.** At the top, change "Viewing as" to **Limited**. The copy count becomes "Available now." Change to **A la Carte**: the cost now mentions a Free Swap, and one calm ad space appears. Switch back to Standard.
5. **My Wish List.** "A wish granted: Dragonfly in Amber is ready for you." Order it. Note each wish's place in line and the "9 of 500" count.
6. **My Library Card.** The library-card header, balances, the Message from the Librarian, "Mark as mailed" (credits go up) and "Mark as received." Scroll to **Settings**: plain on/off switches, Vacation Hold and Requestor Conditions.
7. **My Bookshelf** (from the Library Card). Try the sample ISBN buttons, including the mistyped one, to see the kind messages. The Golden Book Rule checklist comes first.
8. **Community → the sample thread.** Member cards with badges. Post a reply. Then open the Honor Roll and "What do badges mean?"
9. **Your First Week** (homepage link). Your reply in step 8 has ticked "Say hello."
10. **Help → Choose your problem**, then the **Import** mock-up and the **Kiosk** (try 3 credits, then 31).

## 3. What's done, and what's not
**Done, step by step:**
- **0, Foundations fixes.** Current prices everywhere, confirmed limits and bonus, robots.txt, the postage line, a header search box and a compact phone menu.
- **1, Find Books.** Search by title, author, ISBN or keyword; genre, format and other filters; favorite genres; Just posted; Most wished for; guest browsing.
- **2, Book pages.** All 81, with simulated ordering, Wish List, TBR Pile, copy counts for Standard only, reviews, a well-traveled copy and "also wished for."
- **3, Wish List and Club Wish List.** Place in line, limits, the Wish Granted moment.
- **4, My Library Card.** Balances, the Librarian's message, mail and receive, reading lists, membership comparison, settings.
- **5, My Bookshelf.** Post 1 or up to 20 ISBNs, the Golden Book Rule, the posting promise (Draft wording).
- **6, Community.** Forums, one thread, Hidden Gems, Book Lists, Honor Roll, badges, an event.
- **7, Homepage.** All ten sections, in the order you asked for.
- **8, Your First Week.** A checklist that ticks itself off, and a Tour Guide's welcome.
- **9, Help.** Searchable answers and the 6-path troubleshooter.
- **10, Import mock-up.** Design only.
- **11, Kiosk.** Sample prices and a credit calculator.
- **12, Polish and checks.** Vocabulary, privacy, accessibility and links.

**Checks:** 57 unit tests (credits, Swap Fees, Free Swaps, wish-list order and limits, search, ISBNs, Kiosk prices, mileage). 93 clicked-through browser checks at phone size. The automated accessibility scan (WCAG 2.1 AA rules) passes on every page at phone and desktop width. 2,848 links checked, none broken. noindex on every page; robots.txt blocks everything.

**Not done, or not real:**
- **Real book covers** (script ready, not yet run).
- **The real catalog** (waiting on the export; it drops in without code changes).
- **Password protection.** Comes with Cloudflare Access when you're ready; nothing was set up, per the work order.
- **Only one forum thread opens.** Writing reviews, voting on lists, tags and notes, messages, starting topics, and joining are "Coming later."
- **Payments, postage, wrappers, email and Amazon** are left out, as instructed.
- **Not tested by people:** with a real screen reader, or by older members. The automated scan can't replace that.

## 4. Decisions to review first
1. **Sample reviews on book pages.** Short invented reviews, labeled Sample. They're placeholder text, not a feature, but they sit near your "no AI-written reviews" rule. Easy to swap for a "reviews will appear here" note.
2. **The menu changed to six buttons:** Home, Find Books, My Wish List, My Library Card, Community, Help. The work order needed Community and Help. Your First Week, Bookshelf and Kiosk are reached from the Library Card and the homepage.
3. **The sample catalog is 81 real books with ISBNs entered from memory.** All pass the check-digit test, but a few may point to a different edition. The cover script will flag any that don't match.
4. **Free Swaps are used automatically** when a Swap Fee is due. The rules don't say whether members choose.
5. **A wished-for book with a copy available shows "Available now: order it"** instead of a place in line.
6. **No book descriptions,** so nothing reads as an AI summary.
7. **"Guest (not a member)" was added to the membership switcher** to show guest browsing. Guests can wish (kept in the browser, with a "join to keep your list" note) but can't order.
8. **Margaret E. of Hendersonville, NC, member since 2009, is the Sample Member.** She has 6 credits, 9 wishes, 7 books on her Bookshelf and 1 book to mail.

Everything else is in DECISIONS.md, dated and grouped by step.

## 5. Questions that need an answer
**For Liese and Richard (club rules):**
- How is the Wish List line ordered, and does membership level matter?
- When a wished-for book is posted, is it offered automatically, or must the member accept it?
- Are Free Swaps used automatically, or does the member choose?
- Do Limited's 30 fee-free requests reset on the anniversary or on January 1?
- How many days does a member have to mail a requested book?
- When is the sender's credit released: on mailing, or on receipt?
- What happens to credits when a book is lost, canceled after mailing, or arrives in poor condition?
- What happens to extra wishes after a member moves to a smaller membership?
- What do Directed Delivery and Multi-Copy Requesting do, and how does Box-O-Books work?

**For you:**
- Should guests get a Wish List, and with what limit?
- Keep the sample reviews, or replace them with a placeholder?
- Will the catalog export include book descriptions we're allowed to show?
- Where should Amazon go, if anywhere?
- Is the menu right?
- Do we want a dark mode?

The full list, with what the site does meanwhile, is in QUESTIONS.md.

## 6. What I'd do next, in order
1. **Your review of the tour,** and answers to the six product questions above.
2. **Run the cover script** on a computer with internet access (one command). Real covers will make the biggest visual difference.
3. **Add the real catalog export** as `data/catalog.csv` and spot-check search and book pages.
4. **Set up GitHub and Cloudflare under PBS,** with Cloudflare Access codes for your email list. I'll walk you through it step by step.
5. **Ask Liese and Richard** the club-rule questions, then turn the "To be confirmed" labels into real rules (each has a test waiting).
6. **Watch three or four long-time members use it on their own phones** for 15 minutes each. That will teach us more than anything else.
7. **Then add,** in order: writing reviews, a second forum and its topics, and the "where your books went" map for the Library Card.
