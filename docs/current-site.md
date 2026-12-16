# The Current PaperBackSwap Site ("Classic"): What Exists and What to Do With It

Reference for the New PBS test site. Written Nov 25, 2026 from a full walkthrough of the live site.

**Privacy:** this file deliberately contains no real member names, usernames, emails or account details. When you show members, forum posts, testimonials, leaderboards or travel routes, **invent names and label them "Sample."**

## The big picture
PaperBackSwap already has almost every feature modern book sites are praised for: a copy's travel history, voted book lists, leaderboards, badges, a human welcome guide, TBR and "read" lists, reviews, and an active community. The problem is that they're **buried**: five dropdown menus with 50+ items, a homepage that leads with an Amazon ad, and dozens of features three clicks deep.

**The job of New PBS is mostly to bring what exists to the front and simplify it, not to invent new things.** Keep the names long-time members know.

## Snapshot numbers (from the public "Pulse of PBS" page, Nov 25, 2026)
These are public site stats and may be shown on the test site as "sample figures."

| Measure | Count |
|---|---|
| Books available now | 562,555 |
| Unique titles available | 234,878 |
| Books posted, all time | 34,379,578 |
| Books mailed, all time | 22,440,908 |
| Books mailed, last 7 days | 2,878 |
| Public member profiles | 145,547 |
| Member testimonials | 3,205 |

## Navigation today
Top bar: **Search · My Account · Community · Help Center · Shop**, plus a site-wide search box (Title, Author, ISBN or Keyword). Each menu opens a long list. A footer repeats about 40 links.

**For New PBS:** a short main menu (e.g. **Find Books · My Library Card · Community · Help**), a prominent search box, and everything else grouped under clear headings. "Shop" items go under My Library Card or a small "Kiosk" link.

## Feature inventory and decisions for the test site
Decisions: **Build** (working with sample data) · **Sample** (design with invented content) · **Coming later** (labeled placeholder) · **Leave out** (not in the test).

### Front door
| Feature today | What it does | Test site |
|---|---|---|
| Logged-in homepage | Large Amazon product carousel in the center; book tools in a sidebar | **Build a new homepage:** books and community in the center. Amazon is not featured. |
| "Please consider supporting PBS" interstitial page | Membership pitch members must click past before entering | **Leave out.** At most, a small friendly banner. |
| "What our Book Club is all about" box | How it works, plus a video | **Build** using the corrected wording in club-rules.md. Note: on the live site its counter shows "0 available books" (a bug). Show the real-looking count. |
| "Want fewer ads?" buttons | Appear on almost every page, often twice | **Leave out** (or show once, gently, for A la Carte only). |

### Finding books
| Feature today | What it does | Test site |
|---|---|---|
| Site search box | Title, author, ISBN or keyword | **Build.** Most important control on every page. |
| Book Browser | Filter by title, author, genre (include/exclude several), format; save searches | **Build** simply: search + genre + format filters. Saved searches: Coming later. |
| Advanced Search | "All of / none of / exact phrase" fields | Fold into a "More options" link. **Coming later.** |
| Books Posted Today | Last 8 days, browsable by hour | **Build** as "Just posted" on the homepage and a browse page. |
| Browse My Favorite Genres | Uses up to 3 favorite and excluded genres from settings | **Build** in a simple form for the Sample Member. |
| Top 100 (six leaderboards) | Wished For, Requested, Posted, Swappers, Referrers, Reviewers; all-time, last 7 days, last 30 days | **Build** "Most wished for" with sample data. **Sample** the member leaderboards (see Recognition). |
| Award Winning Books | 13 awards (Pulitzer, Booker, Newbery, Hugo, Edgar…) with winners by year | **Coming later.** |
| NYT Best Sellers | NYT data with "Buy from Amazon" buttons | **Leave out.** Licensing must be confirmed first. |
| Club Tag Cloud | 250 most-used member tags | **Coming later.** Use the top tags to choose homepage themes (see Members below). |

### Book page and ordering
| Feature today | What it does | Test site |
|---|---|---|
| Book listing | Cover, title, author, ISBN-10/13, format, genre, star rating with count | **Build** a clean book page. |
| Order This Book | Spends a credit; shown when a copy is available | **Build** as the main button (simulated; no real order). |
| +Wish / +RL / +Tag / +Note | Add to Wish List, Reading/Reminder List, tag, private note | **Build** +Wish prominently. Others as small secondary actions or Coming later. |
| Copies available / wishers | Standard members can see the number of available copies | **Build:** "3 copies available · 207 members wish for this." |
| Member reviews | Latest and Most Helpful, thumbs up/down | **Sample** a few reviews on the book page. |
| Series | Members tag "1st in series," "2nd in series" heavily | **Build** a simple "Book 2 in a series" note when data allows. |
| Most Traveled Copies | Each copy's city-by-city route, miles traveled, current holder, "Order THIS Copy (Become Owner #14)" | **Sample.** This is a signature feature. Show one "Well-traveled copy" on the homepage and on book pages, with invented cities and names. |

### Wish lists and lists
| Feature today | What it does | Test site |
|---|---|---|
| Wish List | Limit by membership (100 / 200 / 500); notifies when a copy is available | **Build** (add, remove, your place in line). |
| Club Wish List ("Wanted Books") | Books members want that you might own; post and mail one to earn a credit right away | **Build** a simple "Books members are waiting for" section near Post Books. |
| My Lists | TBR Pile, Books I've Read, Reminder list, Reviews, My Tags, Suggested to Me, FABIL (book recommendations) | **Build** TBR Pile and Books I've Read on the Library Card. Others Coming later. |
| Book Lists | Member-made lists: Open (anyone adds), Friends, Closed; votes, watchers, comments; all public | **Sample** 3–4 lists on the homepage and a list page ("Where to start in Fantasy," "1001 Books to Read…"). Pick lists by hand; don't just show top votes. |
| Goodreads/StoryGraph import | Doesn't exist | **Mock-up page only** (per CLAUDE.md). Imported "to-read" goes to Wish List or TBR Pile; "read" goes to Books I've Read. |

### Posting books (members' Bookshelf)
| Feature today | What it does | Test site |
|---|---|---|
| Post Books | Four ways: one ISBN; up to 20 ISBNs; a file of ISBNs; manual form for books without an ISBN | **Build** single and multiple ISBN entry (simulated). Others Coming later. |
| Posting agreement | One-time confirmation that posting means you'll mail it; current wording is harsh | **Build** a friendly version, marked "Draft wording." |
| Golden Book Rule | Condition standard (see club-rules.md) | **Build** as a friendly checklist on the posting page. |
| Vacation Hold | Pause your Bookshelf | **Coming later.** |

### My Account → "My Library Card"
| Feature today | What it does | Test site |
|---|---|---|
| Account summary | Credits, PBS Money, Free Swaps, Books Posted, Membership Level | **Build** with the Sample Member switcher. |
| Message From the Librarian | Personal tips on the account page | **Build** as a warm message box (sample text). |
| Records links | Transaction Archive, Referrals, Club Communications, Credit / Money / Free Swap registries, Transfer Credits, Receipts | Group under one **"Records"** heading. **Coming later.** |
| Transfer Credits | Move credits between your PBS, SwapaCD and SwapaDVD accounts | **Coming later.** |
| Settings | Vacation hold, digest and wish-list emails, privacy, nickname profile, forum signature, newsletter, "I DO NOT WANT" email checkboxes, Requestor Conditions | **Sample** a simplified page: on/off switches; "Requestor Conditions" as checkboxes (smoke-free home, pet-free home) plus a short note field. |
| Personal Messages, Friends | PMs between members; friends list; "Search Friends' Books" | **Coming later.** |
| Maps | Map of all members; who mailed to you; who you mailed to | **Coming later.** (A future "where your books went" map for the Library Card.) |

### Community
| Feature today | What it does | Test site |
|---|---|---|
| Discussion Forums | ~40 forums; posting requires an annual membership | **Sample** the forum front page and one thread. Group: active forums first; quiet ones under "More forums." |
| Forum rules | 18+, no vulgarity, no selling, politics only in its own forum, "a friendly site" | **Build** the rules box with this meaning. |
| Hidden Gems | Member-picked undiscovered books and authors | **Sample** on the homepage. |
| Member Testimonials | 3,205 testimonials submitted for publication | **Sample** 3–4 on the homepage (invented names). Themes below. |
| Member events | Holiday Card Swap, Kiva Team PBS, Mindful Owning, local chapter meetups | **Sample** one "What members are up to" item. |
| Donations | Friends of PBS, School Donation (currently "0 schools asking"), In Memory, Military Donation | **Coming later.** |
| Spread the Word | Referral link, printable bookmarks with your name, flyers, cards, banners, widget/API | **Coming later.** |
| PBS Blog, Newsletter Archive | Exist | Link placeholder. |
| Eclectic Pen (member stories), Recipes, Photo Gallery | Mostly 2006–2016 content | **Leave out** (archive later). |

**Forum activity (for realistic sample content):**
- Busiest by far: **Games** (3.2M posts) and **Club Members' Thoughts** (1.8M). Long-running social threads (jokes, "today," weather, "Need a smile?") keep members coming daily.
- Active book forums: **Historical Fiction, Mystery & Thrillers, Love & Romance, Hidden Gems, Random Acts of Kindness, Questions about PBS.**
- Many genre and special-interest forums have had no posts since 2022–2024.
- There's a long-running "Suggestions wanted for PBS" thread started by the PBS Team.

### Recognition (the Honor Roll already exists)
| Feature today | What it does | Test site |
|---|---|---|
| Top Swappers / Reviewers / Referrers | Leaderboards (all time, 7 days, 30 days) | **Sample** a monthly **Honor Roll** on the homepage: top swappers and most helpful reviewers this month. Invented names. |
| Member of the Month | Badge and recognition | **Sample** one feature. |
| Badges | Shown next to member names (legend below) | **Sample** a few on forum posts and profiles. |

**Badge legend (existing):**
- Membership: Limited (blue key), Standard (gold key), Boxer (Box-O-Books subscriber), Journaler (retired service), Printable Postage user (flag), APO/FPO/DPO address (ribbon).
- Giving: Friends of PBS (5 tiers by credits donated, 3 to 201+), School Donation apples (1–5), Military Donation (eagle).
- Volunteers: Book Image collection (BIC/BIA/BI), Book Data Correction (BDC/BDA/BD), **Tour Guides** (TGC/TGAC/TGL/TG), Game Moderators (GMC/GM), Book Bazaar coordinator (BBZ), PBS Blog contributor/coordinator (typewriter).
- Other: Member of the Month (MoM), PBS Cruise attendees.

Note: **volunteers already run** member onboarding (Tour Guides), cover images and book-data corrections. New PBS should credit and support them.

### Help
| Feature today | What it does | Test site |
|---|---|---|
| Help Center | Topic buttons, Quick Help questions, search | **Sample** a simplified Help page. |
| "Choose your problem" troubleshooter | Pick your situation, get guided answers | **Build** the pattern with 5–6 sample paths. Good design to keep. |
| Ask the Librarian | Help questions answered in the librarian voice | Keep the name. Link placeholder. |
| Live Help | Lists Tour Guides online for a quick PM; often none available | **Coming later.** |
| Tour Guide | Each new member is assigned a volunteer guide who sends a welcome | **Sample** in the first-week checklist ("Your Tour Guide, [invented name], says hello"). |

**Most common member problems (from Quick Help), all during the swap itself:** request canceled after I mailed it · request disappeared · book lost in the mail · can't mark mailed or received · can't print my wrapper · problem with a book I received or sent · received two copies · not getting emails. Design future trading pages so these are rare and easy to resolve.

### Shop ("Kiosk") and the PBS Market
| Feature today | What it does | Test site |
|---|---|---|
| Kiosk | Book Credits, PBS Money, memberships, Box-O-Books, gift certificates | **Sample** a simple pricing page using the current prices in club-rules.md. No real purchases. |
| PBS Market | 117,100+ new books for cash or cash + 1 credit; non-members can buy | **Coming later** (one link). |
| Amazon placements | Carousel, "Buy from Amazon" buttons | **Leave out** of the test. (Real revenue; placement is Austin's later decision.) |

## Who the members are (from the Club Tag Cloud and testimonials)
- **Most-used tags:** Romance (1,922 members), Historical Fiction (1,436), Children's books (1,250), Fiction, Humor (1,130), Fantasy (1,045), Thriller (1,006), Christian / Christian Fiction (~990 each), Science Fiction (936), History (945), Cookbook (875), Biography (859), Suspense, Classic, Young Adult, Self-help, Vampires, Christmas, Homeschool (661), Oprah's Book Club, Large Print.
- **Series reading** is common ("1st in series" through "5th in series").
- **Testimonial themes:** saving money; "nothing replaces the joy of receiving a book in the mail"; friends made in the forums and local chapters; giving a loved one's books a good home; helping classrooms and teens; retirees and full-time RV travelers.
- Members are long-tenured (many since 2008–2010) and lean older. Readability and familiar names matter more than novelty.

**Use these to choose sample homepage content:** romance, historical fiction, mystery/thriller, fantasy, Christian fiction, cozy mysteries, large print, homeschool.

## Names to keep exactly
Bookshelf · Wish List · Club Wish List · TBR Pile · Books I've Read · Book Credits · PBS Money · Free Swaps · Wrapper (the printed mailing label) · Printable Postage · Vacation Hold · Box-O-Books · Hidden Gems · Ask the Librarian · Tour Guide · Member of the Month · Friends of PBS · Pulse of PBS · Golden Book Rule · Kiosk · PBS Market · Book Lists

## Known problems on the live site (avoid repeating them)
- "How it works" box shows "0 available books."
- Paperback Nonfiction bestseller tab is empty; several covers don't load.
- Email settings use confusing "I DO NOT WANT" checkboxes.
- Forum signature editor has ~40 word-processor buttons.
- Many features silently require a nickname profile.
- The public landing page shows outdated prices ($20 / $12 / 49¢). Current prices are in club-rules.md.
