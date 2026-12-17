# Security review (launch item C31)

Reviewed 2026-12-16 on branch `claude/project-thread-m0acz1`, over the whole site as it stood on `rebuild-test-site` plus the sign-in, joining and closing work. Re-run this review before cutover and after any big change to the server.

## Summary
No serious problems found. Two things must happen before launch (marked **Before launch**), and a few small improvements are listed for later.

## What was checked

### Sessions
- Session cookie `pbs_session`: random 256-bit token, `HttpOnly; Secure; SameSite=Lax; Path=/`, 30 days. Only its SHA-256 hash is stored. **OK.**
- Every request re-reads the member and checks `status = 'active'`, so freezing or closing an account takes effect at once; staff status changes, password resets and account closing delete the member's sessions. **OK.**
- Password changes sign out every other session and keep the current one. **OK.**
- Later: a "signed in on these devices" list with "sign out everywhere". Not needed for launch.

### Cross-site requests (CSRF)
- Every `POST` must carry an `Origin` header equal to the site's own; anything else is refused with 403 (tested). Only `GET` and `POST` are accepted. No `GET` route changes a member's data (the book lookup only caches public book details). **OK.**
- `SameSite=Lax` cookies add a second layer.

### Passwords and codes
- New passwords: scrypt (N=2^15, r=8, p=3, 16-byte salt), compared in constant time; the settings live in each hash so they can be raised, and weaker hashes are re-hashed on the next good sign-in. See decisions.md (Argon2id isn't available in Cloudflare Workers).
- Unknown emails take the same time as real ones (a dummy hash), and every sign-in, reset and join answer is the same whether or not the email is a member's.
- 6-digit emailed codes: 15 minutes, 5 tries each, 5 codes an hour per email, 30 an hour per IP address (test mode only: Sample @example.test sign-in codes have their own 600-an-hour IP limit, so testing from one computer doesn't lock testers out); stored hashed.
- Old-site passwords: a stub (`verifyLegacy` in `src/server/passwords.js`) until Daniel's export names the format (D2). Until then imported members use emailed codes.

### Rate limits and bot protection (C9)
- Password tries: 40 per IP per 15 minutes; after 3 wrong for one email the human check (Turnstile) appears; after 20 wrong in an hour only the emailed code works for that email. The emailed code always works, so no known member is ever locked out by the check.
- Joining: human check on every join, 10 join codes per IP an hour.
- Existing limits: messages per hour, Help questions per hour.
- **Before launch:** add the `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` Cloudflare secrets (Austin, free Turnstile widget under the PBS Cloudflare account). Without them the human check is off (test mode).

### Staff permissions
- Staff routes are marked `'staff'` in one table in `src/server/api.js`; each call re-checks `is_staff` in the database (`requireStaff`), not a cookie flag. Staff can't change their own status. Every staff change writes the staff log with a required note. **OK.**

### Text from members (the old site stored script injections)
- The server only returns JSON; no page is built from member text on the server.
- Every page that puts member text into HTML runs it through `esc()` (`src/lib/api.js`). Checked: messages, forums, Member Card, Wish List, Staff Desk, Box-O-Books, Wrapper, Giving, lists, Top 100s, Find Books, book pages. Messages built for `confirm()` or `textContent` aren't HTML. **OK.**
- The importer must treat old-site text as plain text too (it does: it stores it as-is and pages escape it on display).

### Security headers
- Added for every page (`public/_headers`, and the Worker adds them as well via `src/server/headers.js`): Content-Security-Policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and the existing noindex. API answers get a locked-down CSP of their own.
- The CSP still allows inline scripts (one small script in `Base.astro`, and `onerror` on cover images). Later: move those into files and drop `'unsafe-inline'`.
- Payments (Stripe) will need `https://js.stripe.com` added to `script-src` and `frame-src` if the Kiosk uses Stripe's own page elements; a redirect to Stripe Checkout needs nothing.

### Dependencies
- `npm audit`: 4 moderate warnings, all in `svgo` → `css-select` → `css-what`, which Astro uses only while building the site. Nothing of it runs on the live site. Recheck when Astro updates.

### Test site
- **Before launch (or sooner):** on the test site anyone with the address can sign in as any Sample member, including Stella (Sample staff), because Sample codes show on screen. That's on purpose for testers and only touches sample data, but the Staff Desk is open to anyone who finds the link. Turning on Cloudflare Access for the test address (CLAUDE.md's original plan) would close it. The on-screen codes switch off by themselves when real email is connected.

## Cloudflare plan
Password hashing takes about 0.2 seconds of computer time per sign-in. Cloudflare's free Workers plan allows 10 milliseconds per request, so **password sign-in needs the Workers Paid plan ($5 a month)**. Emailed codes work on either plan.
