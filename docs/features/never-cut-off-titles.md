# Never cut off book titles

**Status: Approved 2026-12-16 [Austin]. Built.**

**What it does:** Titles always show in full and wrap onto more lines when needed; buttons stay modest so the title is the biggest thing.

**Why:** Members complained that titles were cut off while big buttons took the space.

**Done looks like:**
- No ellipsis or line clamp anywhere in the site's styles. `npm run check` fails the build if one appears.
- Long titles wrap, even single long words.
