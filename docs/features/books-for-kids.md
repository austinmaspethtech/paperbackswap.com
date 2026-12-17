# Books for Schools (was Books for Kids)

**Status:** reworked Dec 17, 2026 (Liese's fourth email, answers 15-19). Page `/books-for-kids/` (URL kept; linked from Giving and the footer), Staff Desk panel, `src/server/kids.js`, migrations 020 (schools) and 026 (gifts).

Builds on the old School Book Donation Program (2009 on). Members no longer mail books and PBS has no receiving address.

1. A member **nominates a school** (name, town, state, why). Staff vet it (the vetted list from the old admin still has to be checked, see questions.md), set its ages, **goal in dollars** and where PBS sends the new books (staff only, never public), and approve it.
2. Members **give Book Credits or PBS Money** to an approved school that is still collecting. The gift comes out of the balance at once (ledger reason `school_gift`). A credit counts for $5.00 (`KIDS_CREDIT_CENTS`); money counts for its face value. No Kiosk fee.
3. When a school's gifts reach its goal it shows "Goal reached". Staff **buy new books** and mark them bought (the school stops taking gifts), then mark them **delivered**; each giver gets an email (`kids_books_delivered`). Every staff step is in the staff log.
4. **Apples:** one apple for each calendar year (UTC) a member gave to a school, on the member page and My giving.

Old pledge tables (`kids_pledges`) are left in place, unused. Gifts are not refunded.
