# design.md — New PaperBackSwap design language

Version 1.3 · Dec 16, 2026 · The 2005 look (section 0a)
Version 1.2 · Dec 16, 2026 · Approved direction: Austin Pickering ("Grown-up classic", after Liese's review; colors to match today's paperbackswap.com)
Version 1.1 · Dec 9, 2026
(Saved Dec 16, 2026 from Austin's paste in the project thread. Logo files: ../brand/.)
Supersedes: "The feel" item 4 ("Paper and ink… deep green… classic serif") in the overnight work order, and brand-notes.md "Design direction" palette/serif lines.

## 0. What changed in 1.2 (Dec 16): wins over anything below where they differ
- **Grown-up classic.** Liese found the bright yellow look "middle school". Members are adults. Keep the classic "Read, Swap, Save" logo and PBS blue, and make it refined and calm.
- **Colors match today's paperbackswap.com, and there is no yellow anywhere** (Austin, Dec 16: "the yellow needs to go away"). The colors were sampled from his screenshot of the Press & Media page: page #F9FAFB, headings #336699, links #1A5B8F, body text #1F2937, light-blue panels #E6F2FF with #99CCFF edges. Notices, page tips and seasonal notes use a soft blue (#EEF5FC) with a steel-blue edge. The header is white with a steel-blue rule. Lit states on maps are light blue. Errors keep their own red. The yellow tokens are gone (`--accent`, `--accent-strong` and `--accent-soft` replace them). The classic logo is blue and white.
- **The Member Card** (was Library Card) and **the Book Passport** keep a warm paper look (#FFFDF8). Stamps are dated, place-like passport stamps in three inks (blue #1F4E8C, red #8A2F2F, green #2E5E3E), each issued at a place: Post Office, Reading Room, Review Desk, Front Porch, Club House, Rare Books Room and Map Room. The Bookworm is retired.
- **Reading Lamp**: an optional warm dark mode beside the text-size control, remembered per browser.
- **Line length** stays under 72 characters for body text. Body text stays 18px or more, and nothing members read is under 15px.
- **Page tips**: an optional sticky note from the Tour Guides on key pages, closed with one click. It is off by default for members from the old site and on for new members, switched in My Account. It is not AI.
- **Photos are real or empty.** Never use stock or invented photos as if they were members'. Use labeled empty frames until members' own photos arrive.
- Tokens live in `src/styles/theme.css`. The table in section 4 is the v1.1 history.

## 0a. The 2005 look (v1.3, Dec 16): wins over anything below where they differ
Austin: the site "has no personality at all"; he wants 2004–2005 vibes that still feel engaging and grown-up. Three home-page mockups were made (https://claude.ai/artifact/RtaymRNpjELhANKSi2cj6T): A "The Reading Room" (classic member portal), B "The Corner Bookshop" (warmer, shelves and paper), C "The Clubhouse" (2006 aqua Web 2.0). Austin picked A mixed with B (Dec 16).
- **Where it lives:** `src/styles/look-2005.css`, loaded after `global.css`. Its gradient and wood colors live there (with Reading Lamp versions), so `theme.css` keeps the flat tokens.
- **Nav:** glossy rounded-top tabs on a thin light-blue rule; the current page's tab is white and joins the page. One glossy bar with a Menu button on phones.
- **Boxes:** panels are white beveled boxes (a soft top-to-bottom gradient, 1px #99CCFF edge, small drop shadow). A panel that starts with an h2 gets a glossy steel-blue title bar with white text.
- **Type:** Georgia for h1 and section headings, featured-in names, the testimonial quote and the footer motto. Trebuchet for everything else. Body sizes unchanged.
- **Covers:** a spine shadow and a slight drop shadow. In a `.shelf`, covers stand on a wooden plank. Until a real cover loads, the stand-in is a cloth-bound book in one of six quiet colors.
- **Starburst:** one burnt-orange (#C2410C) "New!" burst on Home's "On members' shelves now". Decoration only, with `aria-hidden`; the heading says it in words. One per page at most.
- **Member Card:** ruled paper lines and a blue band on top.
- **Page:** a faint vertical pinstripe; content up to 1120px.
- **Never:** yellow, animated GIFs, blinking, hit counters, ad banners, cut-off titles, text under 15px. This replaces the "Leave behind: NEW! badges" line in section 6 for the one Home starburst only.

## 1. The idea
Early-2000s PaperBackSwap on the outside, a modern, calm, accessible system underneath. Nostalgia is the skin. Discipline is the skeleton.

## 2. Genre: Quiet
One job and one hero element per screen. Hierarchy by type size and weight. The thing they came for is biggest. Generous space. No mascot, streaks or confetti.

## 3. What we own
- Signature moment: **Wish Granted**. A blue ink stamp lands on the yellow Member Card, showing the wait, the sender's town and "owner #N". The only loud moment.
- Owned object: **the Member Card**. Yellow card, blue border, rounded corners. Stamps are status only.
- Logo (Dec 16, Austin and Liese): the classic PaperBackSwap.com "Read, Swap, Save" logo, pbs-logo-classic.svg (header, on its own white label so the white book pages read on the yellow frame) and pbs-mark-classic.svg (favicon). Traced from the old site's logo; swap in the original vector file if PBS still has one. The newer yellow logos (pbs-logo-stacked.svg, pbs-logo-horizontal.svg) stay in public/brand for later use.

## 4. Color tokens (one theme file only)
| Token | Hex | Use |
|---|---|---|
| brand-yellow | #FFCC33 | header, panel borders, Member Card, Wish Granted bg |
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
