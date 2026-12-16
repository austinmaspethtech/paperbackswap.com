# Technology and known problems

- Admin runs on PHP 7.4 (no security updates since 2022). MySQL database (unconfirmed). Search uses Sphinx.
- The admin changelog's last entry is from 2012. One admin report is broken (missing chart font).
- Payments: PayPal. Postage: Endicia. Bot check: Cloudflare Turnstile.
- 2025 redesign: members disliked the all-white look, pale blue text and extra clicks; staff darkened the blue in Feb 2026.
- May 2026: the Turnstile check locked many members out (mostly Firefox and Mac) for weeks.
- Email deliverability: about 1,000 "blocked emails" and 130 "DMARC issue" feedback items.
- Ad-tracking values are stored unsanitized (script-injection strings seen in a report).
