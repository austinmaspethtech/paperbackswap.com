-- Books for Schools (Liese, Dec 17): members give Book Credits or PBS Money to vetted schools. Nothing is mailed
-- and PBS has no receiving address. When a school's target is reached, PBS buys NEW books and sends them.
-- The old pledge tables (020) are left in place, unused.
ALTER TABLE kids_schools ADD COLUMN IF NOT EXISTS target_cents integer CHECK (target_cents > 0);
ALTER TABLE kids_schools ADD COLUMN IF NOT EXISTS books_bought_at timestamptz;
ALTER TABLE kids_schools ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

CREATE TABLE IF NOT EXISTS kids_gifts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  school_id   bigint NOT NULL REFERENCES kids_schools(id),
  kind        text NOT NULL CHECK (kind IN ('credit', 'money_cents')),
  amount      integer NOT NULL CHECK (amount > 0),
  value_cents integer NOT NULL CHECK (value_cents > 0),   -- what the gift is worth toward the school's target
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kids_gifts_school ON kids_gifts (school_id);
CREATE INDEX IF NOT EXISTS kids_gifts_member ON kids_gifts (member_id, created_at);
