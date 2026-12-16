-- More feeling: where each copy has been (states only), thank-you notes, Club Stories, Meet the Staff,
-- and the wish date kept on a request for the Wish Granted moment. See docs/features/more-feeling.md.
-- Rewards range 200-249.

-- The state a copy lived in while it was on each member's shelf. Kept on the copy when it's posted, so a
-- later move doesn't rewrite the journey, and only the two-letter state is ever kept or shown.
ALTER TABLE posted_copies ADD COLUMN IF NOT EXISTS home_state char(2);
CREATE OR REPLACE FUNCTION posted_copies_home_state() RETURNS trigger AS $$
BEGIN
  IF NEW.home_state IS NULL THEN
    SELECT state INTO NEW.home_state FROM member_addresses WHERE member_id = NEW.member_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS posted_copies_home_state ON posted_copies;
CREATE TRIGGER posted_copies_home_state BEFORE INSERT ON posted_copies FOR EACH ROW EXECUTE FUNCTION posted_copies_home_state();
UPDATE posted_copies pc SET home_state = a.state FROM member_addresses a WHERE a.member_id = pc.member_id AND pc.home_state IS NULL;

-- Thank-you notes: the member who received a book can leave one short note for the member who mailed it.
CREATE TABLE IF NOT EXISTS thank_notes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  bigint NOT NULL UNIQUE REFERENCES requests(id),
  from_id     bigint NOT NULL REFERENCES members(id),
  to_id       bigint NOT NULL REFERENCES members(id),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz,
  hidden      boolean NOT NULL DEFAULT false,      -- hidden by staff after a report
  reported_at timestamptz
);
CREATE INDEX IF NOT EXISTS thank_notes_to ON thank_notes (to_id, created_at DESC) WHERE NOT hidden;

-- Club Stories: members' own words about the club. Members send them in; the team chooses which to show.
CREATE TABLE IF NOT EXISTS club_stories (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id    bigint REFERENCES members(id),
  attribution  text NOT NULL CHECK (char_length(attribution) BETWEEN 2 AND 80),  -- e.g. "JuneBug, Kentucky"
  body         text NOT NULL CHECK (char_length(body) BETWEEN 20 AND 1500),
  status       text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'shown', 'not_shown')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_by   bigint REFERENCES members(id),
  decided_at   timestamptz
);
CREATE INDEX IF NOT EXISTS club_stories_shown ON club_stories (decided_at DESC) WHERE status = 'shown';

-- Meet the Staff: friendly profiles of the team and Tour Guides, written by staff, on the Help page.
CREATE TABLE IF NOT EXISTS staff_profiles (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint REFERENCES members(id),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  role        text NOT NULL CHECK (char_length(role) BETWEEN 2 AND 60),
  kind        text NOT NULL DEFAULT 'staff' CHECK (kind IN ('staff', 'tour_guide')),
  blurb       text NOT NULL CHECK (char_length(blurb) BETWEEN 10 AND 600),
  favorite    text CHECK (char_length(favorite) <= 120),   -- a favorite book
  since_year  int CHECK (since_year BETWEEN 1990 AND 2100),
  sort        int NOT NULL DEFAULT 100,
  shown       boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- How long the member had wished for a book when they ordered it (for the Wish Granted moment and
-- Your Year in Books). The wish itself is removed once the book is ordered, so the date is kept here.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS wished_since timestamptz;
CREATE OR REPLACE FUNCTION requests_wished_since() RETURNS trigger AS $$
BEGIN
  IF NEW.wished_since IS NULL THEN
    SELECT w.added_at INTO NEW.wished_since
    FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn JOIN wishes w ON w.work_id = e.work_id AND w.member_id = NEW.requester_id
    WHERE pc.id = NEW.copy_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS requests_wished_since ON requests;
CREATE TRIGGER requests_wished_since BEFORE INSERT ON requests FOR EACH ROW EXECUTE FUNCTION requests_wished_since();
