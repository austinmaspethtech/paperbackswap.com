# Club life: grown-up look, Book Passport, the club map, photos, videos and Home figures

Status: Built (Dec 16, rewards branch, migration 204). Asked for by Austin, and by Liese in her review.

## What members see
- **Look.** Today's paperbackswap.com colors in the grown-up classic direction (design.md 1.2), plus a **Reading Lamp** warm dark mode next to the text size.
- **Member Card** (was Library Card). It shows a standing chip, the newest four passport Stamps and **Your map of the club**: two tile maps of the states your books went to and came from, with counts. It shows states only.
- **Book Passport** (`/stamps/`). It replaces the Bookworm. It's a booklet of dated Stamps, each issued at a place: Post Office, Reading Room, Review Desk, Front Porch, Club House, Rare Books Room and Map Room.
- **New Stamps:**
  - Most Wanted, and Super Swapper (5 top-10 most-wished books mailed).
  - Long-Awaited Wish (a year or more), and Keeper of Wishes.
  - First Post, Beautifully Wrapped (10 "extra great job" marks), Tip of the Hat (10 kudos) and Mailbox Day.
  - States: Ten States Reached, Halfway Across the Map, Coast to Coast; Mail from Ten States, Twenty-Five States Sent Your Way, From Every State; and Beyond the Fifty (DC, territories, APO/FPO).
- **Standing:** Member, Friend of the Club (5 swaps, 3 people), Trusted Member (25, 10), Senior Member (100, 30, 1 year) and Distinguished Member (300, 75, 3 years). "People" means different established members who thanked you in any way.
- **Page tips** from the Tour Guides on 7 key pages. Each closes with one click. They're switched on or off in My Account, and are off by default for imported members.
- **Home:**
  - A time-of-day greeting, or a club-anniversary greeting.
  - "The power of our community": $82M member savings, 656K+ books available and 10K+ members. Austin gave these figures on Dec 16, and staff can edit them.
  - A books-swapped odometer, members here now, "On this day", a strip of recent photos and Haul of the Week.
- **Community:** Around the club links, and a Guestbook (one line a day; members can report a line).
- **New pages:**
  - `/book-clubs/`: 6 interest clubs, each with its own discussion.
  - `/album/`: the Photo Album and Mailbox Day hauls, with the books in each haul linked.
  - `/videos/`: Member Videos, loaded only when you press play, from youtube-nocookie.
  - `/creators/`: PBS Creators, opt-in.
  - `/gatherings/`: members only, public places, with RSVPs and photos afterwards.

## Safety
- Every photo, video and gathering is held for staff first.
- Photos need a description. When people are shown, the member must confirm that everyone agreed. Hidden photo details are stripped.
- Gatherings must be at a public place, and a venue with a street number is refused.
- The map and copy travel show states only.
- Credits only come from staff: the yearly thank-you credit is at most 10 a month. Mugs are marked by hand.

## Staff Desk
The Club life panel has:
- The thank-you credit list.
- The mug list (off until switched on).
- Guestbook reports.
- Video and gathering queues.
- Haul of the Week.
- The Home figures.

Photos use the existing photo queue.

## Code
- `db/migrations/204_club_life.sql`
- `src/server/club-life.js`, `src/lib/club-life.js`, `src/lib/passport.js`
- `src/server/feeling.js` (`clubMap`), `src/server/rewards.js`
- `src/live/life.js`, `src/live/staff-life.js`
- Tests: `tests/club-life.test.js`
