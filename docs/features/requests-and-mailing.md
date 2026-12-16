# Requests and mailing

**What it does:** The life of a request: requested, accepted (4 days to say yes), mailed (mail-by 5 days after accepting, 2 more to mark it), received. Side paths for declined, expired, canceled, lost (26 days, 35 outside the lower 48) and received with a problem.

**Done looks like:** Runs on the server with deadlines enforced by a scheduled job, emails at each step, and ledger entries in the same transaction.

**Status:** Rules and tests built in `src/lib/ledger.js`; no server yet.
