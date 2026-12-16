# Sign-in, joining and closing an account

Launch items C7 (password sign-in), C8 (joining), C9 (bot protection), C10 (closing an account). Security notes: `docs/security-review.md`.

**Status:** Built on branch `claude/project-thread-m0acz1` (Dec 16, 2026). Tested in `tests/signin-join.test.js` and clicked through in a browser against the real API on an in-memory database.

## Sign In (`/sign-in/`)
- Email and password, with "Show my password". Or "Email me a code instead" (6 digits, 15 minutes). The code always works, so nobody is locked out.
- "Forgot your password?" (`/forgot-password/`): emailed code, then a new password. Signs out every other device.
- My Account → Signing in → "Set or change my password" (`/password/`). Members without a password (everyone imported, and Sample members) can set one there after signing in with a code.
- Old-site passwords: waiting on Daniel's export (D2). `verifyLegacy()` in `src/server/passwords.js` is the one place to fill in. Until then those members use emailed codes, then set a new password.

## Joining (`/join/`)
1. Email, plus the "I'm not a robot" check. We email a 6-digit code. If the email already belongs to a member, that email says so instead (the page answers the same either way).
2. Code, first and last name, nickname, US mailing address (APO/FPO/DPO with AA/AE/AP), password, membership (A la Carte free; Standard $25 and Limited $15 start once paid in the Kiosk), 18+ and US boxes, and the PaperBackSwap promise (`src/lib/agreement.js`, versioned; each member's accepted version is saved).
- New members go to Your First Week (A la Carte) or the Kiosk (paid levels).
- **New-member bonus:** members who joined on the new site get 2 Book Credits once 10 books are on their Bookshelf (books taken down without mailing don't count). Paid once. Imported members don't get it.

## Bot protection
- Human check (Cloudflare Turnstile) only on joining and after 3 wrong passwords for one email. If it can't load, the page offers the emailed code.
- Rate limits per IP (hashed) for codes, passwords and joins. Off until Austin adds `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` as Cloudflare secrets.

## Close My Account (`/close-account/`, linked from My Account)
- Shows what's left behind: Book Credits, PBS Money and Free Swaps (not refunded), books on the Bookshelf (taken down), Wish List (set aside).
- Won't close while swaps are in progress (books to mail, books on the way, Box-O-Books trades, Market orders).
- Needs the password (if set) and typing CLOSE. Optional reason. Signs out everywhere and sends an email.
- Nothing is deleted. Staff can reopen it by setting the status back to active on the Staff Desk.

## Emails these send (templates for the email work)
`sign_in_code`, `password_reset_code`, `password_changed`, `join_code` (no member yet: the address is in `data.to`), `join_already_member`, `welcome`, `account_closed`. All go through `mailer.send({ memberId, template, data })`.
