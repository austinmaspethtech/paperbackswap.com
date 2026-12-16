# Features

One file per feature. **Status** says how far it is. Files marked **Proposed** come from the member feedback review (https://claude.ai/artifact/CtmcUZeavcNRJXPPRigZ6j) and are **not approved** until Austin says so in `docs/decisions.md`.

## Approved scope
- [Home page](home.md): Built with sample data.
- [Find Books](find-books.md): Built in the browser against 20 sample books.
- [Book page](book-page.md): Built; ordering is simulated; reviews say "coming later".
- [Wish List](wish-list.md): Place in line and limits built (sample); offers, auto-request and Reminder List not built.
- [Wish Granted](wish-granted.md): Built as a page; triggered by a test button.
- [My Member Card](member-card.md): Built with sample data.
- [My Bookshelf (posting books)](bookshelf.md): Built against the sample catalog; scanning and manual entry not built.
- [Requests and mailing](requests-and-mailing.md): Rules and tests built in `src/lib/ledger.js`; no server yet.
- [Book Credits, Free Swaps and PBS Money](credits-and-money.md): Logic and tests built; database not connected.
- [Kiosk and memberships](kiosk.md): Built as a display; buying is "coming later".
- [Community](community.md): Built with sample posts; only the reply box works, and nothing is saved.
- [Help](help.md): Built with 8 answers.
- [Your First Week](first-week.md): Built with sample data.
- [Import a to-read list](import.md): Design only.
- [Sign-in, joining and closing an account](sign-in.md): Built on `claude/project-thread-m0acz1` (passwords, emailed codes, joining, bot protection, closing).
- [Payments](payments.md): Adapter placeholder only.
- [Printable Postage](postage.md): Adapter placeholder only.
- [Email](email.md): Not built.
- [Migration and cutover](migration.md): Reconciliation check built; waiting on the export.
- [Book details (covers and descriptions)](book-details.md): Server lookup built; covers showing. (approved Dec 16)
- [At-a-glance strip](at-a-glance-strip.md): Built with sample data. (approved Dec 16)
- [Text-size control](text-size-control.md): Built; remembered per browser. (approved Dec 16)
- [Never cut off book titles](never-cut-off-titles.md): Built and checked. (approved Dec 16)
- [Stamps, Honor Roll, spotlights and Welcome Credits](stamps-and-honor-roll.md): Built (Dec 16, rewards branch). (approved Dec 16)
- [Welcome back, reactions, smilies, photos and Member Blogs](community-fun.md): Built (Dec 16). (approved Dec 16)
- [More feeling: copy travel, thank-you notes, Wish Granted, Club Stories, Our Story, Meet the Staff, seasons, Year in Books](more-feeling.md): Built (Dec 16). (Austin asked Dec 16)
- [Club life: grown-up look, Book Passport, club map, photos, videos, Home figures](club-life.md): Built (Dec 16). (Austin and Liese, Dec 16)
- [Press & Media, Featured in and What members are saying](press.md): Built (Dec 16). (Austin asked Dec 16)

## Proposed (from member feedback, not approved)
- [New arrivals in my favorite genres](new-arrivals-in-favorite-genres.md)
- [Mark received from tracking](auto-received-from-tracking.md)
- [Photos on problem reports](problem-report-photos.md)
- [Search one member's Bookshelf](search-one-bookshelf.md)
- [Exports and history](exports-and-history.md)
- [Author and series alerts](author-and-series-alerts.md)
- [Gentle rollout](gentle-rollout.md)
- [Stay signed in longer](longer-sign-in.md)
- [Staff Desk tools (C28)](staff-tools.md)
- [Speed budget (C37)](speed-budget.md)
