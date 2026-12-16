# Text-size control

**Status: Approved 2026-12-16 [Austin]. Built; remembered per browser.**

**What it does:** A, A+ and A++ buttons in the top band switch between normal, large (120%) and larger (140%) text. The choice is applied before the page draws, so the page doesn't jump.

**Why:** Many members say their eyesight is changing.

**Done looks like:**
- Three sizes, with the current one marked for screen readers (`aria-pressed`).
- Remembered in the browser now; saved on the member's account once sign-in exists. (Not yet.)
- Every page stays usable at the largest size: nothing overlaps or gets cut off.
