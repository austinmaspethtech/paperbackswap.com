# design.md — New PaperBackSwap design language

Version 1.1 · Dec 9, 2026 · Approved direction: Austin Pickering
(Saved Dec 16, 2026 from Austin's paste in the project thread. Logo files: ../brand/.)
Supersedes: "The feel" item 4 ("Paper and ink… deep green… classic serif") in the overnight work order, and brand-notes.md "Design direction" palette/serif lines.

## 1. The idea
Early-2000s PaperBackSwap on the outside, a modern, calm, accessible system underneath. Nostalgia is the skin. Discipline is the skeleton.

## 2. Genre: Quiet
One job and one hero element per screen. Hierarchy by type size and weight. The thing they came for is biggest. Generous space. No mascot, streaks or confetti.

## 3. What we own
- Signature moment: **Wish Granted**. A blue ink stamp lands on the yellow Library Card, showing the wait, the sender's town and "owner #N". The only loud moment.
- Owned object: **the Library Card**. Yellow card, blue border, rounded corners. Stamps are status only.
- Logo (Dec 16, Austin and Liese): the classic PaperBackSwap.com "Read, Swap, Save" logo, pbs-logo-classic.svg (header, on its own white label so the white book pages read on the yellow frame) and pbs-mark-classic.svg (favicon). Traced from the old site's logo; swap in the original vector file if PBS still has one. The newer yellow logos (pbs-logo-stacked.svg, pbs-logo-horizontal.svg) stay in public/brand for later use.

## 4. Color tokens (one theme file only)
| Token | Hex | Use |
|---|---|---|
| brand-yellow | #FFCC33 | header, panel borders, Library Card, Wish Granted bg |
| brand-yellow-soft | #FEDC71 | hover/selected on yellow |
| panel-cream | #FFFFCC | content panels |
| page-bg | #FFFFFF | page |
| surface-grey | #F4F4F4 | footer, table stripes |
| brand-blue | #0066CC | nav bar, primary buttons, stamp ink (white text OK) |
| brand-blue-light | #87ABFC | selected nav/hover; ink text only, never white |
| link | #004A94 | links |
| link-visited | #551A8B | visited (to be confirmed) |
| ink | #000000 | headings |
| ink-soft | #333333 | body |
| ink-muted | #595959 | captions |
| border | #CCCCCC | dividers, inputs |
| error | #CC0000 | real errors only |
Rules: yellow frames, blue acts. Yellow on blue only for large text (24px+, or 19px+ bold). Red only for real problems. Covers carry book pages.

## 5. Type
One family: "Trebuchet MS", "Lucida Grande", Tahoma, Verdana, sans-serif. Scale 14 (captions) / 17 (body min) / 20 / 24 / 32 / 48 (hero numbers). Line height 1.5 body, 1.2 headings. Links underlined in body text.

## 6. Shape, space, texture
Spacing 4/8/16/24/32. One radius: 8px. Panels: cream fill, 2px brand-yellow border, 8px radius, 16px padding. Header: yellow strip with horizontal logo (~110px, 60px on phones), blue nav bar below; one menu button on phones. Gloss gradient (#0066CC to ~8% darker, 1px lighter top edge) only on the nav bar and primary buttons. One icon set, single color, 20–24px, always with a text label. Warm blue/yellow line illustrations, no stock photos. Leave behind: ad banners, NEW! badges, counters, crowded sidebars, 11px text, layout tables.

## 7. Motion
Fades and slides at 150–250ms ease-out. One spring: the Wish Granted stamp (~400ms). Respect reduced motion.

## 8. Voice: the Librarian
Warm, plain, neighborly. Club vocabulary (Wish List, Book Credits, PBS Money, Bookshelf, Golden Book Rule, Tour Guide, Stamps, Honor Roll). Never score, points, XP, leaderboard, users, content. Full guide: new-pbs-librarian-voice.md (not yet in project files).

## 9. Designed moments
Empty Wish List, no search results, request canceled, lost in the mail (calm, not red), Wish Granted, first swap ("Your first stamp. Welcome to the club.").

## 10. Emails
Yellow header strip with logo, cream body, one blue button. Wish Granted, Please mark received, Canceled or lost. Nothing sent from a live system until Austin approves.

## 11. Not allowed
Countdowns, scarcity, streaks, red badges, pop-ups, emoji as design, extra gradients, more than one font/icon set/radius, logo changes, real member data (samples labeled "Sample").

## 12. Ship checklist
One job and one hero; tokens only; AA contrast; Trebuchet, body 17px+; spacing scale and 8px radius; labeled icons; fades under 250ms; empty/error/win states designed; Librarian voice; looks like PBS circa 2005 at a glance and reads like a 2027 site on a phone.
