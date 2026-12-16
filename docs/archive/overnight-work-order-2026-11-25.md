# Overnight Work Order: Finish the New PBS Test Site

From: Austin Pickering (Managing Member). Written Nov 25, 2026.
Read with: `CLAUDE.md`, `docs/current-site.md`, `docs/club-rules.md`, `docs/brand-notes.md`, `docs/competitive-comparison.md`.
If anything conflicts: this work order > `current-site.md` > `club-rules.md` > `CLAUDE.md`.

> Status (Dec 2026): all steps below were completed on Nov 25, 2026. See `PROGRESS.md`. Kept here for reference on scope, limits and the intended feel.

## The goal
By morning, Austin wants a complete, clickable **private test site** that shows what a new PaperBackSwap could feel like: modern and easy on a phone, but warm, nostalgic and community-first. It should feel like walking into a well-loved neighborhood library where people know your name, not like an app or a store.

## How to work tonight
Austin is asleep and **cannot answer questions**. So:
- **Don't stop to ask.** Make the most reasonable choice, write it down in `DECISIONS.md` (what you chose and why), put anything genuinely uncertain in `QUESTIONS.md`, and keep going.
- **Work through the steps in order.** Finish each step, run its checks, write a one-paragraph note in `PROGRESS.md`, then start the next.
- **If you're cut off or reach a limit,** stop at the end of a finished step, update `PROGRESS.md` with exactly where you are and what's next, so "continue" picks up cleanly.
- **Keep everything working after every step.** Never leave the site broken overnight.

## Hard limits (never cross these, even to finish faster)
1. **No real member data.** Invent every member name, username, city, route, review, forum post, testimonial and leaderboard entry, and label it "Sample." Never use names from any screenshot or document.
2. **No accounts, no deploying, no publishing.** Don't create or sign into GitHub, Cloudflare or anything else. Don't put the site on the public internet. Deliver previews here in the chat only.
3. **No real integrations tonight.** Payments, PayPal, Endicia/USPS postage and wrapper printing, email, the real PBS database, logins and Amazon are **out of scope**. Show each as a clearly labeled "Coming later" placeholder where it would appear.
4. **No secrets.** No passwords, keys or tokens in any file.
5. **No member-facing AI.** No chatbots, AI-written summaries or AI-written reviews anywhere.
6. **No new club rules.** Don't invent policies (e.g. "any edition" wishes, priority in line). Use `club-rules.md`; if a rule is missing, use a labeled placeholder and log it.
7. **Stay private:** keep the noindex tag on every page and a robots.txt that blocks everything.

## Sample data
- **Books:** no catalog export has arrived yet. Build a sample catalog of about **80 real, well-known published books** (titles, authors, ISBNs, formats and genres are public facts) that reflect what PBS members actually read: romance, historical fiction, mystery and thriller, cozy mysteries, fantasy, Christian fiction, science fiction, classics, children's books, cookbooks, biography, large print, and a few series (books 1–3). Use Open Library covers by ISBN, stored locally, with a plain designed placeholder if none exists. Structure the data so a real catalog CSV can replace it later without code changes. Note this in `DECISIONS.md`.
- **Members:** invent a small cast (about 25) with warm, believable names and US towns, varied ages and tenures (some "member since 2008"). Label all "Sample."
- **Numbers:** you may use the public Pulse figures in `current-site.md` (e.g. 562,555 books available) labeled "Sample figures."
- **Sample Member switcher** (Standard / Limited / A la Carte) stays on every page and changes what's shown (limits, fees, forum posting, ads note) using the prices and limits in `club-rules.md`.

## The feel: warmth, community, home
Apply these on every page:
1. **Greet people like a librarian would.** "Welcome back, Margaret. 3 books are waiting for you." Warm, plain, never salesy.
2. **Show people, not just products.** Every key page shows a sign of real members: who posted it, who's waiting for it, who reviewed it, where it's been.
3. **Calm, not urgent.** No countdowns, pop-ups, streak pressure, "only 2 left!" or red badges. Gentle notices only.
4. **Paper and ink.** Cream backgrounds, deep green and a warm accent, a classic serif for headings, subtle textures at most. Covers are the main color on the page.
5. **Familiar names.** Keep PBS's own words: Bookshelf, Wish List, Club Wish List, TBR Pile, Books I've Read, Book Credits, PBS Money, Free Swaps, Wrapper, Hidden Gems, Ask the Librarian, Tour Guide, Member of the Month, Golden Book Rule, Kiosk.
6. **Small human touches.** A "Message from the Librarian," a Tour Guide's welcome, the Golden Book Rule as a friendly promise, a quote about books in the footer.
7. **Readable for everyone.** Large text, high contrast, big tap targets, simple navigation, works with one thumb on a phone. Aim for WCAG 2.1 AA.
8. **Illustrations over stock photos.** Simple, warm line drawings or icons (books, mailboxes, a library card). No photos of people.

## Steps, in order

### Step 0: Finish the Foundations fixes (if not already done)
- Current prices on every page (Standard $25/yr, Limited $15/yr, A la Carte 99¢ per request, 55¢ Printable Postage fee).
- Wish-list limits 100 / 200 / 500 and the new-member bonus (post 10+ books, get 2 free) shown as confirmed.
- robots.txt blocking all search engines.
- "How swapping works" includes: you pay postage on books you send; books you receive arrive postage-paid.
- Site-wide search box in the header (title, author, ISBN or keyword).
- Compact menu on phones so content shows on the first screen.
- **Check:** no "$20", "$12" or "49¢" anywhere in the site.

### Step 1: Browse and search
- Search results by title, author, ISBN or keyword, with clear "no results" help.
- Browse by genre and format (paperback, hardcover, audio CD), and "Browse my favorite genres" for the Sample Member.
- "Just posted" list (books posted recently).
- "Most wished for" (from the Top 100 idea).
- Guest browsing works without signing in; adding to a Wish List as a guest shows a friendly "join to keep your list" note.
- "More options" link for advanced search: Coming later.
- **Check:** search finds books by each field; filters combine correctly; works on a phone.

### Step 2: The book page
- Cover, title, author, format, genre, ISBNs, star rating with count, series note ("Book 2 in the Thornfield series. Have you read Book 1?").
- Main buttons: **Order This Book** (simulated; shows what would happen and the credit it would use) and **+ Wish List**. Secondary: + TBR Pile, + Tag, + Note.
- "3 copies available · 207 members are waiting for this" (copy count visible to Standard only, per the rules).
- 2–3 sample member reviews with "helpful" counts.
- **A well-traveled copy:** one copy's journey, city by city, with total miles and "Become owner #14." Sample routes only.
- "Members who wished for this also wished for…" based on the sample data (simple overlap, not AI).
- **Check:** ordering changes the Sample Member's credits in the simulation; credit math tests pass (audio CDs cost 2).

### Step 3: Wish List and Club Wish List
- Add, remove, and see your place in line (first come, first served, labeled placeholder per rules).
- Wish List limit by membership (100 / 200 / 500) with a gentle note when near the limit.
- A "Wish Granted" moment: a warm notice when a wish becomes available (simulated).
- **Club Wish List ("Books members are waiting for"):** books others want that the Sample Member could post and mail to earn a credit right away.
- **Check:** tests for wish-list order and limits pass.

### Step 4: My Library Card
- Header like a real library card: name, member since, membership level, badges.
- Balances: Book Credits, PBS Money, Free Swaps, books posted, sent, received, **Wishes Granted**.
- **Message from the Librarian** (warm, specific tips).
- **TBR Pile** and **Books I've Read** lists.
- "Records" section (Transaction Archive, receipts, transfers): Coming later.
- Membership comparison with current prices and benefits from `club-rules.md`.
- Settings sample: on/off switches for emails (not "I DO NOT WANT" boxes), Vacation Hold toggle (simulated), **Requestor Conditions** as checkboxes (smoke-free home, pet-free home) plus a short note.
- **Check:** switching membership level updates limits, fees and benefits everywhere.

### Step 5: Post books (your Bookshelf)
- Post by single ISBN and by up to 20 ISBNs at once (simulated lookup against the sample catalog).
- **Golden Book Rule** as a friendly checklist before posting.
- One-time posting promise in friendly language, marked "Draft wording."
- Bookshelf view of posted books; "Books members are waiting for" shown nearby.
- File upload and manual entry for books without ISBNs: Coming later.
- **Check:** posting adds to the Bookshelf; invalid ISBNs get a kind, clear message.

### Step 6: Community
- **Forums front page:** active forums first (Club Members' Thoughts, Games, Historical Fiction, Mystery & Thrillers, Love & Romance, Hidden Gems, Random Acts of Kindness, Questions about PBS), quieter ones under "More forums." Sample topic counts and recent posts.
- **One sample thread** with member cards (badge, member since, posts) and the forum rules box (meaning from `club-rules.md`). A la Carte sees "Join to post" gently.
- **Hidden Gems** page with member picks.
- **Book Lists:** 3–4 sample lists ("Where to start in Fantasy," "Cozy mysteries for a rainy week," "1001 Books to Read…") and one list page with votes and contributors.
- **Honor Roll:** this month's top swappers, most helpful reviewers and Member of the Month.
- **Badges:** show a few on member cards, with a small "What do badges mean?" page using the legend in `current-site.md`.
- Member events ("Holiday Card Swap sign-ups are open"), sample only.
- **Check:** every name is invented and labeled "Sample."

### Step 7: The homepage (front door)
Order, top to bottom:
1. Warm greeting and the search box.
2. For the Sample Member: "Waiting for you" (wishes available, books to mail).
3. **How it works** in four short steps, including postage.
4. **Just posted** row.
5. **What members are talking about** (3–4 forum threads).
6. **Hidden Gems** and one **Book List**.
7. **A well-traveled copy** with its route.
8. **This month's Honor Roll** and Member of the Month.
9. **3 sample testimonials** reflecting real themes: saving money, the joy of mail, friendship, giving books a good home.
10. **The club in numbers** (sample Pulse figures).
- No Amazon carousel, no "Want fewer ads?" buttons, no interstitial pitch page.
- **Check:** on a phone, the greeting, search and "Waiting for you" fit on the first screen.

### Step 8: Your First Week
- A checklist: post 5 books, add 10 wishes, say hello in the forums, read the Golden Book Rule, set Requestor Conditions.
- A welcome from your **Tour Guide** (sample volunteer) with a "Send a message" placeholder.
- Progress shown gently, no pressure.

### Step 9: Help
- Simplified Help Center with a search box and topics.
- **"Choose your problem" troubleshooter** with 5–6 sample paths (request canceled after I mailed it, book lost in the mail, can't mark received, can't print my wrapper, problem with a book I received).
- **Ask the Librarian** and Live Help: Coming later.

### Step 10: Import your to-read list (mock-up)
- Page design for importing from Goodreads or StoryGraph: upload step, a preview of what matched, a clear **"what didn't match"** report, and where books go (to-read → Wish List or TBR Pile; read → Books I've Read).
- Clearly labeled "Design only. Not working yet."

### Step 11: Kiosk (sample pricing page)
- Memberships, Book Credits ($5.00; $4.85 each for 3+; limit 30 a month), PBS Money, Box-O-Books ($8/yr), gift certificates, all from `club-rules.md`.
- Every "Buy" button shows "Coming later. No purchases on the test site."
- PBS Market: a single "Coming later" link.

### Step 12: Polish and checks
- Accessibility pass toward WCAG 2.1 AA (contrast, headings, labels, keyboard use, alt text on covers).
- Test every page at phone width (390px) and desktop.
- Vocabulary pass: PBS names used consistently; no tech jargon on member-facing pages.
- Privacy pass: search the whole site for any name that isn't invented; confirm "Sample" labels; confirm noindex on every page and robots.txt.
- All tests pass (credits, wish-list order and limits, membership switching).
- No broken links; every placeholder says "Coming later."

### Step 13: The morning report
Write `MORNING-REPORT.md` and post the same text in chat:
1. **Preview link** (in-chat preview) and the zip of the built site.
2. **A 10-minute tour:** the exact clicks Austin should make, in order, to see the best of it.
3. **What's done** (by step) and **what's not**, honestly.
4. **Decisions you made** overnight (from `DECISIONS.md`), the ones Austin should review first at the top.
5. **Questions** that need Austin, Liese or Richard (from `QUESTIONS.md`).
6. **What you'd do next,** in priority order.
Keep it plain English. Austin does not read code.
