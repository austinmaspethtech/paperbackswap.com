-- My Account settings, the Reminder List / TBR Pile / Books I've Read, Giving, and the Honor Roll opt-in.

-- Email and privacy choices. Daily Digest and offer emails follow the old site's defaults (unconfirmed).
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS digest_email   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS offer_email    boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS honor_roll     boolean NOT NULL DEFAULT false,  -- show my nickname on the Honor Roll
  ADD COLUMN IF NOT EXISTS vacation_since timestamptz;

-- One table for a member's book lists. 'reminder' emails when someone posts the book, without a place in line.
CREATE TABLE IF NOT EXISTS member_lists (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id  bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  work_id    bigint NOT NULL REFERENCES works(id),
  list       text NOT NULL CHECK (list IN ('reminder', 'tbr', 'read')),
  added_at   timestamptz NOT NULL DEFAULT now(),
  legacy_id  bigint,
  UNIQUE (member_id, work_id, list)
);
CREATE INDEX IF NOT EXISTS member_lists_work ON member_lists (work_id, list);

-- Giving: causes members can give credits or PBS Money to. Real causes come from Austin; seeded ones say "Sample".
CREATE TABLE IF NOT EXISTS causes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        text NOT NULL UNIQUE,
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS donations (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  cause_id    bigint NOT NULL REFERENCES causes(id),
  kind        ledger_kind NOT NULL CHECK (kind IN ('credit', 'money_cents')),
  amount      bigint NOT NULL CHECK (amount > 0),
  in_memory_of text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS donations_cause ON donations (cause_id);

-- Help desk: staff replies the member can read, and problem reports tied to a request.
ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS kind       text NOT NULL DEFAULT 'question' CHECK (kind IN ('question', 'problem')),
  ADD COLUMN IF NOT EXISTS request_id bigint REFERENCES requests(id),
  ADD COLUMN IF NOT EXISTS reply      text CHECK (char_length(reply) <= 5000),
  ADD COLUMN IF NOT EXISTS replied_at timestamptz;
