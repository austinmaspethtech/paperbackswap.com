-- New members to review (Liese's review, Dec 16): one account per person. Every new account waits in a
-- Staff Desk queue that shows likely duplicates (same or similar address, name, email pattern, card,
-- and, weakly, the same network). Welcome Credits wait until the account is cleared. No ID checks.
-- NULL review_status means nothing to review (members from before this, and imported members).
ALTER TABLE members ADD COLUMN IF NOT EXISTS review_status text
  CHECK (review_status IN ('pending', 'cleared', 'exception', 'duplicate'));
ALTER TABLE members ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE members ADD COLUMN IF NOT EXISTS reviewed_by bigint REFERENCES members(id);
ALTER TABLE members ADD COLUMN IF NOT EXISTS review_note text CHECK (char_length(review_note) <= 500);
ALTER TABLE members ADD COLUMN IF NOT EXISTS duplicate_of bigint REFERENCES members(id);
-- A salted hash of the network address the member joined from: one weak signal, never shown as an address.
ALTER TABLE members ADD COLUMN IF NOT EXISTS join_net_hash text;
CREATE INDEX IF NOT EXISTS members_review_pending ON members (created_at) WHERE review_status = 'pending';
CREATE INDEX IF NOT EXISTS members_join_net ON members (join_net_hash) WHERE join_net_hash IS NOT NULL;

-- The card behind each Stripe payment, as Stripe's fingerprint (the same card gives the same fingerprint;
-- it is not the card number). Filled from the charge.succeeded webhook and matched by PaymentIntent.
CREATE TABLE IF NOT EXISTS stripe_cards (
  payment_intent   text PRIMARY KEY,
  card_fingerprint text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stripe_cards_fp ON stripe_cards (card_fingerprint);
