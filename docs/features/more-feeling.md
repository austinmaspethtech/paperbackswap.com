# More feeling: travel, thank-you notes, Wish Granted, Club Stories, Our Story, Meet the Staff, seasons, Year in Books

**Status: Built (Dec 16, rewards branch, migration 203).** Austin asked "how can we make the website have more feeling?" No member-facing AI; everything here is counted from club records or written by people.

## What members see
- **Where a copy has traveled** (book page, under each copy that has been to more than one home): "This copy has traveled through 3 states: Montana, Kansas and Ohio, 4 homes in all", with a small tile map of the US behind "See its journey on the map". **States only**: the state is saved on the copy when it's posted (`posted_copies.home_state`), so a later move doesn't rewrite it, and no city, street or name is ever shown. A copy that never left one state says "all in Montana" and has no map.
- **Thank-you notes**: after "Mark as received", the member can leave the sender a short note (2–500 characters, once per swap, within 60 days of arrival; also from My History). The sender gets an email that a note is waiting (not the note itself) and reads it under **Thank-you notes** on their Library Card, kept apart from the request notes added in C25. The sender can report a note; staff hide it or keep it, logged.
- **The Wish Granted moment** (`/wish-granted/?request=id`): a bigger stamp that lands with a thump and paper bits (plain fade for members who prefer less motion), who is sending it and from which state, "You'll be home No. 4 for this copy", how long it was on their Wish List, and the map of where the copy has been. Shown when a member says yes to a Wish List offer, and when a book that was on their Wish List arrives; then it offers the thank-you note. Books ordered without a wish get the same page with an "Arrived" or "On Its Way" stamp.
- **Club Stories** on Home: members send a story (20–1,500 characters, signed the way they choose); staff pick which to show; the newest 3 picks show. One story waiting per member.
- **Our Story** (`/our-story/`, public, in the footer): a draft page with dashed boxes for Austin and Richard to write (how it started, the family, a timeline). Only one sentence is stated as fact: it's a family business. Nothing else is invented.
- **Meet the Staff** on Help (`#staff`): staff and Tour Guide cards written on the Staff Desk (first name or nickname, role, a few words, favorite book, "with the club since"). Hidden on the real site until there's at least one.
- **Seasonal touches**: one small yellow band at a time, by date (New Year, spring cleaning, summer reading, autumn, a spooky week, Thanksgiving week, year end). Closing it hides it for that season in that browser. Dates and words: `SEASONS` in `src/lib/feeling.js`.
- **Your Year in Books** (`/year-in-books/`, members only, kept out of search engines): books that came to you and that you passed along, where they came from and went (states, with maps), favorite shelves, longest wish granted, thank-you notes, reviews, posts. Any year since joining. Linked from the Library Card and the December banner.

## Staff Desk
"Club Stories, thank-you notes and Meet the Staff": stories waiting (Show on Home / Don't show), reported notes (Hide / Keep, reason required), and the profile form (add, edit, hide). All logged in `staff_actions`.

## Where it lives
- `db/migrations/203_feeling.sql`: `posted_copies.home_state` (filled when a copy is posted), `thank_notes`, `club_stories`, `staff_profiles`, `requests.wished_since` (the wish date, kept when the request is made because the wish itself is deleted).
- `src/server/feeling.js` (server), `src/lib/feeling.js` (limits, state names, tile map, seasons, wait wording), `src/live/thanks.js`, `src/live/staff-feeling.js`.
- Pages: `wish-granted.astro`, `our-story.astro`, `year-in-books.astro`; edits to Home, Help, Library Card, My History, book pages, Staff Desk, Base (season band, footer link).
- API: `GET /api/copies/travel?ids=`, `GET /api/requests/{id}/granted`, `POST /api/requests/{id}/thanks`, `GET /api/thanks`, `POST /api/thanks/read`, `POST /api/thanks/{id}/report`, `GET|POST /api/stories`, `GET /api/staff-profiles`, `GET /api/year-in-books?year=`, and `/api/admin/thanks`, `/api/admin/stories`, `/api/admin/staff-profiles`.
- Tests: `tests/feeling.test.js` (15) and 9 click-through checks in `scripts/e2e.mjs`.

## Open
- Our Story copy, the founding year and any milestones: Austin and Richard (questions.md #44).
- Copies imported from the old site have no travel history before launch (the old site didn't keep one), so journeys start at the import.
