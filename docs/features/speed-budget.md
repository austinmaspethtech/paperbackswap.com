# Speed budget (C37)

**Goal:** every page opens fast on a slow phone on a weak signal: main content in under 2.5 seconds on Lighthouse's "Slow 4G" with a 4x slower CPU.

- **Budget check in `npm run check`** (`scripts/speed-budget.mjs`): each page plus the styles, scripts and pictures it loads up front, compressed, must stay under 80 KB (the press page 130 KB, for its 561 stories), and no single script or stylesheet over 50 KB. About 30 KB of every page is the classic logo SVG, used as-is. Dec 16: heaviest pages are /press/ 120 KB, /member-card/ 61 KB, /staff/ 60 KB, Home 53 KB.
- **Slow-phone timing** (`node scripts/slow-phone.mjs [paths]`, after a build; not in CI): Dec 16, every page tested showed its main content in 0.5–0.6 s and finished loading in under 1.5 s, served locally (no database). Live-site numbers add the database round trip for signed-in parts.
- **Caching:** built scripts and styles (hashed names) are kept a year; logos, smilies, pictures and the barcode reader a week; pages always check for a newer copy. Set by the Worker (`cacheControlFor` in `src/server/headers.js`) and mirrored in `public/_headers`. Covers from `/covers/` are kept 30 days; without R2 the redirect to Open Library is remembered for a day.
- **Covers:** lists use Open Library's M size (about 180 px), the book page L (about 500 px, for sharp phone screens). Every cover is lazy-loaded except the book page's main cover, which loads first. The barcode reader (WebAssembly) loads only when someone presses Scan.
- **Not yet:** covers in WebP or at exact sizes (needs Cloudflare Images or resizing, a paid add-on), and caching for public API answers.
