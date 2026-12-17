# Press & Media, "Featured in" and What members are saying

**Status:** Built Dec 16, 2026 (Austin asked: "I want all these reviews as well"). Page: `/press/`. Home has a "Featured in" strip and a testimonial carousel.

## Where it came from
A one-time, read-only pass over the old site's public pages, at Austin's request, on Dec 16:
- Press & Media (`/press_media/`): all 556 story pages, plus 5 list entries that never had a page (561 in all, 2005–2015).
- The 4 magazine covers the old page showed (People, Real Simple, O, Better Homes and Gardens).
- TV coverage (`/videos/`): 11 clips the old site hosts itself; 2 more stories are YouTube videos.
- What Members are Saying (`/testimonials/`): all 25 testimonials.
- Press releases: the 4 PBS releases (2006, 2007, 2008, 2011), pasted by Austin.
- A photo Austin supplied (a man holding a PBS mailer beside stacks of books). Caption left for Austin.

Each original link was checked from a browser (does the site still answer?) and against the Wayback Machine for an archived copy. Result on Dec 16: 353 still answer, 180 are gone (135 of those link to an archived copy, 45 say the link no longer works), 27 never had a link. The Wayback Machine timed out on 65 links; re-running `scripts/build-press-data.mjs` with a fresh link check may find more archived copies. "Still answers" means the site responds, not that the article is still there, so every story with an archived copy shows that link too.

## Copyright rules we follow
- **Articles:** outlet, date, headline, byline, one or two sentences quoted word for word, and a link. Never the full article. The quote is picked automatically as the first sentence that names the club, and `scripts/build-press-data.mjs` refuses to write a quote that isn't an exact substring of the article text. Typos inside quotes and headlines are left as they were.
- **Dead links:** when the original site doesn't answer and the Wayback Machine has a copy, the story links to the archived copy and says so. When neither works, it says the link no longer works.
- **Press releases:** PBS's own words, shown in full and marked historical.
- **Testimonials:** shown in full with the name line as the old site showed it (Austin asked). The Home carousel shows only the ones under 450 characters that don't quote a price or fee (testimonials aren't dated and prices have changed; QA round 7 #7), in full, never cut. All 25 stay on `/press/`.
- **"Featured in":** plain text names in one muted serif style, no trademark logos. Every name links to a story in `press.json`.

## Decided Dec 16 (Builder, under Austin's go-ahead to decide for him)
Press contact is press@paperbackswap.com. Cover scans stay as the old site shows them. TV clips keep playing from the old site for now (hosting them is a later decision). Names stay as the old site already shows them publicly. The photo caption is still to come from Austin.

## Background for the later hosting decision
1. **The 4 magazine cover scans** (`public/press/*.jpg`): the magazines own them. The old page showed them for years; confirm PBS is comfortable continuing, or swap for text.
2. **The 11 TV clips:** the stations own them. They still play from the old server (`paperbackswap.com/pub/press_media/videos/`). Before cutover, copy them to our own storage (Cloudflare R2) if PBS has the stations' OK, or link to the stations instead.
3. **People named in the releases and testimonials:** the 2007 and 2006 releases name members (the contest winners and a member quote), and testimonials show first name, last initial, nickname and town. Austin asked for them as published on the old site; Liese may want to check with long-time members.
4. The **photo's caption** is set (Dec 17, Austin: it is his father, who started PBS over 20 years ago): "Richard Pickering, PaperBackSwap’s founder, with a PBS mailer" (name added at Austin's ask, Dec 17). No date.

## Files
- `src/data/press.json` (built by `scripts/build-press-data.mjs` from the scrape, which stays outside the repo because it holds full article text)
- `src/data/press-releases.js`, `src/data/press-extras.js` (covers, Featured in, TV clips), `src/data/testimonials.json`
- `src/pages/press.astro`, Home (`src/pages/index.astro`), styles at the end of `src/styles/global.css`
- Old addresses redirect: `/press_media/press_media_detail.php?id=N` → `/press/#p-N`, `/testimonials/` → `/press/#members`, `/videos/` → `/press/#tv`, `/press.php` → `/press/#reporters`.
- YouTube plays only after a click, from youtube-nocookie.com (added to the page's CSP `frame-src`).
