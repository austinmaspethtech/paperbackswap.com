# Books for Kids

**Status:** built Dec 16, 2026 (Austin's ask). Page `/books-for-kids/` (linked from Giving and the footer), Staff Desk panel, `src/server/kids.js`, migration 020.

Builds on the old School Book Donation Program (2009 on: members nominated schools and gave Book Credits; PBS provided the books). Giving credits still happens on `/giving/`. This adds real books:

1. A member **pledges** children's books: how many (1-200), what ages, optionally a listed school. At most 3 open pledges at a time.
2. Staff **assign** the pledge to an approved school or a PBS hub, with mailing details. The member gets an email (`kids_pledge_assigned`) and sees the address on the page. Addresses are never shown publicly.
3. The member **marks it mailed**. They pay postage, as with any swap (test mode: nothing is charged).
4. Staff record that **it arrived**. The member gets a thank-you email, and the running total goes up.

Members can **nominate a school** (name, town, state, why). Staff approve or decline it, and add its mailing details and ages. Only approved schools are listed. Every staff step goes in the staff log.

Open questions: docs/questions.md (Books for Kids).
