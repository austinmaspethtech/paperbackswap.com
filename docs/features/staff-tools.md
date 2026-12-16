# Staff Desk tools (C28)

**What it does:** The tools the old admin had, on the Staff Desk (`/staff/`) and a Volunteer Desk (`/volunteer/`). Server: `src/server/staff-tools.js`. Migration 022. Tests: `tests/staff-tools.test.js`.

- **Notes on a member:** private notes on a member's record (pin to the top, remove). Members never see them. Separate from the staff log, which records every change.
- **Volunteer roles:** Tour Guide, Book Data volunteer, Game Moderator, given and ended from a member's record with a reason. Tour Guides and Game Moderators get a label beside their name in the forums. Book Data volunteers use the Volunteer Desk. Game Moderators can hide posts in the Games forum.
- **Book data (Volunteer Desk):** find a book by ISBN, book number or words; fix title, author, genre and series; change an edition's format; write a description (kept when outside lookups refresh); move an edition to the right book; merge two records of the same book. A merge moves editions, wishes, reviews, lists and everything else that points at the book. A member who wished for both keeps the earlier date. Duplicates (two reviews by one member) are dropped and counted in the log. A merge can't be undone.
- **Moderate from the post itself:** staff (any forum) and Game Moderators (Games) see "Hide post" and "Hide this whole topic" on the topic page, with a reason for the log. The Staff Desk form still shows hidden posts again.
- **Problem reports:** the questions list filters to problem reports or questions, and shows how many days each has waited.
- **Market shipping:** each order shows the ship-to address; staff pick a carrier, add an optional tracking number and mark it shipped. The member gets a "on its way" email with the tracking number and sees it on the Market page.
- **Box-O-Books desk:** boxes waiting for an offer (with days), quiet trades (an offer unanswered 7+ days, or accepted 21+ days and not finished) with a "check in by email" button (once a week), and suggested matches between two waiting boxes (emails both owners).
- **Reports:** card payments in the last 30 days by item and refunds, PBS Money / Book Credits / Free Swaps held for members, how requests from the last 90 days turned out, average days from mailed to received, swaps finished by month, and the last 30 days' new members and books posted.

**Not yet:** a CSV download of the reports, and the old admin's "projects and TODO list" (the team uses its own tools for that).
