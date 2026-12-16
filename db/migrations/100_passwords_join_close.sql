-- Password sign-in, joining, bot protection and closing an account (launch items C7-C10).
-- Numbers 100-149 belong to the sign-in work, so parallel branches don't collide.

-- Passwords. members.password_hash / password_scheme already exist (001). New hashes are
-- 'scrypt' (see src/server/passwords.js); imported ones keep the old site's scheme until the
-- member's first sign-in, when they are re-hashed.
ALTER TABLE members ALTER COLUMN password_scheme SET DEFAULT 'scrypt';
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS password_set_at   timestamptz,
  -- Joining: what the new member confirmed, and when.
  ADD COLUMN IF NOT EXISTS adult_confirmed_at timestamptz,             -- "I am 18 or older"
  ADD COLUMN IF NOT EXISTS agreement_version  text,                    -- the posting agreement they accepted
  ADD COLUMN IF NOT EXISTS agreed_at          timestamptz,
  ADD COLUMN IF NOT EXISTS chosen_level       membership_level,        -- what they picked at joining (paid levels start once paid)
  -- New-member bonus: only members who joined on the new site qualify (not imported members).
  ADD COLUMN IF NOT EXISTS bonus_eligible     boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bonus_given_at     timestamptz,
  -- Closing an account.
  ADD COLUMN IF NOT EXISTS closed_at          timestamptz,
  ADD COLUMN IF NOT EXISTS close_reason       text CHECK (char_length(close_reason) <= 500);

-- One-time codes for joining (confirms the email belongs to the person) and for resetting a password.
-- Same shape as sign_in_codes, but keyed by email because a joiner isn't a member yet.
CREATE TABLE IF NOT EXISTS email_codes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  purpose     text NOT NULL CHECK (purpose IN ('join', 'reset')),
  email       citext NOT NULL,
  code_hash   text NOT NULL,                   -- SHA-256 of the code; the code itself is never stored
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    int NOT NULL DEFAULT 0,
  used_at     timestamptz
);
CREATE INDEX IF NOT EXISTS email_codes_lookup ON email_codes (purpose, email, created_at DESC);

-- Rate limits and failed sign-ins. One row per event; counted over a short window and swept daily.
-- bucket is like 'pw_fail:email:<sha256>' or 'join:ip:<sha256>'. Emails and IPs are stored hashed.
CREATE TABLE IF NOT EXISTS rate_events (
  bucket  text NOT NULL,
  at      timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_events_bucket ON rate_events (bucket, at DESC);

-- The new-member bonus is paid at most once per member.
CREATE UNIQUE INDEX IF NOT EXISTS ledger_new_member_bonus_once ON ledger_entries (member_id) WHERE reason = 'new_member_bonus';
