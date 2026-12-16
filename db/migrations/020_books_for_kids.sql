-- Books for Kids (Austin, Dec 16): members give children's books for schools, building on the old
-- School Book Donation Program (members nominated schools and gave credits; PBS provided books).
-- Here members also pledge real books: staff assign each pledge a school (or a PBS hub) and send the
-- mailing details, the member mails the box, and the school's arrival is recorded.
CREATE TABLE IF NOT EXISTS kids_schools (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 120),
  city         text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 60),
  state        char(2) NOT NULL,
  why          text CHECK (char_length(why) <= 1000),          -- the nominator's reason
  ages         text CHECK (char_length(ages) <= 60),           -- e.g. "K-5", set by staff
  ship_to      text CHECK (char_length(ship_to) <= 600),       -- mailing details, staff only until a pledge is assigned
  nominated_by bigint REFERENCES members(id),
  status       text NOT NULL DEFAULT 'nominated' CHECK (status IN ('nominated', 'approved', 'declined', 'closed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  decided_at   timestamptz
);
CREATE INDEX IF NOT EXISTS kids_schools_status ON kids_schools (status, created_at);

CREATE TABLE IF NOT EXISTS kids_pledges (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id    bigint NOT NULL REFERENCES members(id),
  book_count   int NOT NULL CHECK (book_count BETWEEN 1 AND 200),
  ages         text CHECK (char_length(ages) <= 60),           -- picture books, early readers, middle grade, teen
  note         text CHECK (char_length(note) <= 500),
  school_id    bigint REFERENCES kids_schools(id),             -- the member's wish, then staff's choice
  ship_to      text CHECK (char_length(ship_to) <= 600),       -- set by staff when assigned
  status       text NOT NULL DEFAULT 'pledged' CHECK (status IN ('pledged', 'assigned', 'mailed', 'received', 'canceled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  assigned_at  timestamptz,
  mailed_at    timestamptz,
  received_at  timestamptz
);
CREATE INDEX IF NOT EXISTS kids_pledges_member ON kids_pledges (member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS kids_pledges_status ON kids_pledges (status, created_at);
