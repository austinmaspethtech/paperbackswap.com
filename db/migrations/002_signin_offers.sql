-- Sign-in (emailed one-time codes and sessions), Wish List offers, and the test-mode email outbox.

CREATE TABLE sign_in_codes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  code_hash   text NOT NULL,                   -- SHA-256 of the code; the code itself is never stored
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    int NOT NULL DEFAULT 0,
  used_at     timestamptz
);
CREATE INDEX ON sign_in_codes (member_id, created_at DESC);

CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,                -- SHA-256 of the cookie value
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX ON sessions (member_id);

CREATE TYPE offer_status AS ENUM ('open', 'accepted', 'declined', 'not_now', 'expired', 'withdrawn');

-- A copy offered to the first member in a Wish List line. 48 hours to answer.
CREATE TABLE wish_offers (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  copy_id      bigint NOT NULL REFERENCES posted_copies(id),
  wish_id      bigint REFERENCES wishes(id) ON DELETE SET NULL,
  member_id    bigint NOT NULL REFERENCES members(id),
  status       offer_status NOT NULL DEFAULT 'open',
  offered_at   timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  responded_at timestamptz
);
CREATE UNIQUE INDEX one_open_offer_per_copy ON wish_offers (copy_id) WHERE status = 'open';
CREATE INDEX ON wish_offers (member_id, status);

-- Test mode: email is written here instead of being sent. Replaced by Postmark at launch.
CREATE TABLE email_outbox (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint REFERENCES members(id) ON DELETE CASCADE,
  template    text NOT NULL,
  data        jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
