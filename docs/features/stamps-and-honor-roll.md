# Stamps, the Book Passport, the Honor Roll, spotlights and Welcome Credits

> Dec 16: the Bookworm is retired. Stamps now fill a **Book Passport** (see [club-life.md](club-life.md)). Older mentions below are kept for history.

**Status:** Built (Dec 16, 2026, branch `claude/project-thread-1vy2o3`, migration 200). Approved direction from Austin (Dec 16): more swaps, more time on the site, more forum and review activity, without gamifying in a way that leaks credits or money.

## The idea in one line
Thank members, in public, for the things that keep the club going (mailing books, helpful reviews, friendly forum posts), and give them a reason to come back every day, while Book Credits keep meaning "a book someone really mailed".

## What members see
- **Stamps** (badges) on the Member Card: 26 of them in five groups. Mailing books (1, 10, 50, 100, 500, 1,000 received), Reading (books received, Wish List books granted), Reviews (written; marked helpful by others), Forums (said hello, 50 posts, thanked by others), The club (Giving, Member of the Week, 1/5/10/20 years). Page: `/stamps/`.
- **The Bookworm**: a little drawing on the Member Card that grows with Stamps, in six stages (Bookworm Egg, Little Bookworm, Bookworm, Well-Read Bookworm, Grand Bookworm, Club Treasure). It gets longer, then glasses, a book, a graduation cap.
- **The Honor Roll** (`/honor-roll/`, our word for leaderboards): this week, this month, this year, all time. Lists: books mailed, most helpful reviewers, good neighbors in the forums (thank yous), reviews written, books received, and the biggest Bookworms (all time). Only members who tick "Honor Roll" on My Account, by nickname.
- **This week at the club** on the home page: Member of the Week, Book of the Day, Book of the Week, Book of the Month, Hot Topic (the forum's busiest topic, our "blog of the week") and Review of the Week.
- **Helpful** button on every review and **Thank you** button on every forum post (not your own).
- **Welcome Credits**: 2 Book Credits set aside the day a new member joins, shown on the Member Card and Your First Week with a checklist, and added once they've posted 10 books and their first mailed book has arrived.

## How each spotlight is chosen
Staff can choose any of them on the Staff Desk (with a line shown on the home page, logged in the staff log). If they don't, the site works it out from the club's own numbers. No AI, no outside data.
| Spotlight | Worked out as |
|---|---|
| Member of the Week | Most active Honor Roll member in the last 7 days (mailing weighs most). Staff see the top 5 as suggestions. |
| Book of the Day | A steady daily rotation among books with a copy free on a shelf now and rated 4+ (or not yet rated). |
| Book of the Week | Most requested in the last 7 days. |
| Book of the Month | Best rated this month with at least 2 reviews; otherwise the most wished-for book. |
| Hot Topic | The topic with the most different members posting in the last 7 days. |
| Review of the Week | The review marked helpful most in the last 7 days. |

## Why it can't be farmed (the guard rails)
1. **Recognition, not money.** Stamps, the Bookworm and the Honor Roll have no cash value and can't be bought, traded or spent. There are no points to collect.
2. **Nothing is stored; everything is counted.** Stamps are recalculated from swaps, reviews and posts each time. If staff hide spam or settle a fake swap, its Stamps disappear with it.
3. **Mailing counts only when the book arrives** (the other member marks it received).
4. **Quality over quantity.** A review counts if it's 150+ characters. Forum posts count if they're 20+ characters, and only 3 a day. The bigger Stamps come from other members' Helpful and Thank you marks, not your own volume.
5. **Marks only count from established members**: in the club 30+ days with at least one finished swap. Never your own. One mark per member per review or post. So a ring of new fake accounts can't pump anyone's Stamps.
6. **Only two things ever add Book Credits**, both through the ledger with a reason, once:
   - **Welcome Credits** (2, `new_member_bonus`): only members who joined on the new site; 10 books posted (books taken down without mailing don't count); the first mailed book must be marked received without a problem, by a member who'd been in the club 30+ days, at a different address; and one welcome per home (street line + ZIP). A fake account can't unlock its own welcome, because no established member will request from it and confirm a book that never came.
   - **Member of the Week** (1 credit, `member_of_week`): only when staff choose the member, once per week (a second pick that week pays nothing). At most 52 credits a year for the whole club.

## Why this should help the business
- Credits are only earned by mailing, so every Stamp line that matters most (mailing, Wish List granted) also means more swaps, and more Swap Fees and Kiosk credit sales.
- Daily and weekly spotlights give members a reason to visit the home page often, and each spotlight links to a book page with "Order This Book" or "+ Wish List".
- Helpful and Thank you marks make writing reviews and forum replies feel noticed, which the 2025 feedback said members miss.
- The Welcome Credits are shown on day one, which is the hook Austin asked for, but they're only added once the new member has actually mailed. That's the moment a new member becomes a real swapper.

## Where it lives
- Rules: `src/lib/rewards.js` (Stamps, Bookworm stages, thresholds, Welcome steps, spotlight periods). Passport drawing: `src/lib/passport.js`.
- Server: `src/server/rewards.js`. Hooks: a book marked received (`club.js` moveRequestTo) and a book posted (`member.js` postBook) both check Welcome Credits.
- API: `GET /api/stamps`, `GET /api/members/{nickname}/stamps`, `GET /api/honor-rolls?period=week|month|year|all`, `GET /api/spotlights`, `POST /api/reviews/{id}/helpful`, `GET /api/works/{id}/my-helpful`, `POST /api/posts/{id}/thanks`, staff `GET/POST /api/admin/spotlights`.
- Pages: `/stamps/`, `/honor-roll/`, home "This week at the club", Member Card Bookworm, Your First Week Welcome Credits, Staff Desk Spotlights.
- Database: migration `200_stamps_spotlights.sql` (review_helpful, post_thanks, spotlights; the bonus columns with IF NOT EXISTS so it merges with migration 100 in either order).
- Tests: `tests/rewards.test.js` (14), plus 6 click-through checks in `scripts/e2e.mjs`.

## Later (not built)
- Show a member's Bookworm next to their name in forum posts and reviews.
- Monthly reading challenges, Tour Guide and volunteer Stamps, referral Stamps.
- An email or on-site note when a Stamp is earned ("Your first Stamp. Welcome to the club.").
- Whether new members should be on the Honor Roll by default (today it's opt-in, as on the old site).
