-- The club, grown up: page tips, kudos, status, new Stamps, the mug list, the Guestbook, the Photo Album,
-- Book Club groups and Gatherings. Rewards range 200-249. See docs/features/club-life.md.

-- Page tips (the friendly helper): null means "the default" (on for new members, off for imported ones).
ALTER TABLE members ADD COLUMN IF NOT EXISTS page_tips boolean;
-- For "members here now" on Home: touched at most every few minutes while a member is signed in.
ALTER TABLE members ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS members_last_seen ON members (last_seen_at) WHERE last_seen_at IS NOT NULL;

-- Kudos: a member tips their hat to another member. Positive only, nothing to take away.
-- Once a year per pair, so it can't be piled on.
CREATE TABLE IF NOT EXISTS kudos (
  from_id    bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  to_id      bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  year       int NOT NULL,
  note       text CHECK (char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_id, to_id, year),
  CHECK (from_id <> to_id)
);
CREATE INDEX IF NOT EXISTS kudos_to ON kudos (to_id);

-- Super Swapper: was the book among the club's 10 most-wished when it was requested?
ALTER TABLE requests ADD COLUMN IF NOT EXISTS top_wished boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION requests_top_wished() RETURNS trigger AS $$
DECLARE w bigint;
BEGIN
  SELECT e.work_id INTO w FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE pc.id = NEW.copy_id;
  NEW.top_wished := w IN (SELECT work_id FROM wishes GROUP BY work_id ORDER BY count(*) DESC, work_id LIMIT 10)
                    AND (SELECT count(*) FROM wishes WHERE work_id = w) >= 3;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS requests_top_wished ON requests;
CREATE TRIGGER requests_top_wished BEFORE INSERT ON requests FOR EACH ROW EXECUTE FUNCTION requests_top_wished();

-- A thank-you Book Credit for the most appreciated members: given by staff, once a member a year, capped a month.
CREATE TABLE IF NOT EXISTS standing_thanks (
  member_id  bigint NOT NULL REFERENCES members(id),
  year       int NOT NULL,
  staff_id   bigint NOT NULL REFERENCES members(id),
  note       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, year)
);

-- Thank-you gifts in the mail (a PaperBackSwap mug), sent by hand by staff. Nothing is bought automatically.
CREATE TABLE IF NOT EXISTS gifts_sent (
  member_id  bigint NOT NULL REFERENCES members(id),
  kind       text NOT NULL DEFAULT 'mug' CHECK (kind IN ('mug')),
  staff_id   bigint NOT NULL REFERENCES members(id),
  note       text,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, kind)
);

-- The Guestbook: one short line, shown at once, hidden by staff if needed.
CREATE TABLE IF NOT EXISTS guestbook (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  hidden      boolean NOT NULL DEFAULT false,
  reported_at timestamptz
);
CREATE INDEX IF NOT EXISTS guestbook_recent ON guestbook (created_at DESC) WHERE NOT hidden;

-- Photo Album and Gatherings photos use the photos table (held for staff, metadata stripped).
ALTER TABLE photos DROP CONSTRAINT IF EXISTS photos_purpose_check;
ALTER TABLE photos ADD CONSTRAINT photos_purpose_check CHECK (purpose IN ('post', 'spotlight', 'album', 'gathering'));
ALTER TABLE photos ADD COLUMN IF NOT EXISTS caption text CHECK (char_length(caption) <= 200);
ALTER TABLE photos ADD COLUMN IF NOT EXISTS people_ok boolean NOT NULL DEFAULT false;  -- "everyone shown agreed"
ALTER TABLE photos ADD COLUMN IF NOT EXISTS gathering_id bigint;
CREATE INDEX IF NOT EXISTS photos_album ON photos (reviewed_at DESC) WHERE status = 'approved' AND purpose IN ('album', 'gathering');

-- Book Club groups: a forum marked as a club, which members join.
ALTER TABLE forums ADD COLUMN IF NOT EXISTS is_club boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS club_members (
  forum_id   bigint NOT NULL REFERENCES forums(id) ON DELETE CASCADE,
  member_id  bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (forum_id, member_id)
);
INSERT INTO forums (slug, name, blurb, sort, is_club)
SELECT v.slug, v.name, v.blurb, v.sort, true FROM (VALUES
  ('club-mysteries', 'Mystery Book Club', 'Cozies, police procedurals and whodunits. A monthly pick and plenty of guessing.', 200),
  ('club-romance', 'Romance Book Club', 'Historical, contemporary and everything sweet or steamy in between.', 201),
  ('club-series', 'Classic Series Club', 'Hardy Boys, Nancy Drew, Bobbsey Twins and the series we grew up with.', 202),
  ('club-historical', 'Historical Fiction Club', 'Stories set in the past, from ancient Rome to the home front.', 203),
  ('club-scifi', 'Science Fiction and Fantasy Club', 'Other worlds, far futures and long series.', 204),
  ('club-classics', 'Classics Book Club', 'The books we meant to read in school, read for pleasure this time.', 205)
) AS v(slug, name, blurb, sort)
WHERE NOT EXISTS (SELECT 1 FROM forums f WHERE f.slug = v.slug);

-- Gatherings: members' meetups in public places. Held for staff before they show.
CREATE TABLE IF NOT EXISTS gatherings (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 100),
  venue       text NOT NULL CHECK (char_length(venue) BETWEEN 3 AND 120),   -- e.g. "Main Street Library, meeting room"
  city        text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 60),
  state       char(2) NOT NULL,
  starts_at   timestamptz NOT NULL,
  details     text CHECK (char_length(details) <= 1000),
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'shown', 'not_shown', 'canceled')),
  decided_by  bigint REFERENCES members(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gatherings_upcoming ON gatherings (starts_at) WHERE status = 'shown';
CREATE TABLE IF NOT EXISTS gathering_rsvps (
  gathering_id bigint NOT NULL REFERENCES gatherings(id) ON DELETE CASCADE,
  member_id    bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gathering_id, member_id)
);

-- Member Videos: a member's own book-haul or review video on YouTube. Held for staff; shown with
-- youtube-nocookie and only loaded when pressed. Only the 11-character video id is kept.
CREATE TABLE IF NOT EXISTS member_videos (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  youtube_id  text NOT NULL CHECK (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  kind        text NOT NULL DEFAULT 'haul' CHECK (kind IN ('haul', 'review', 'other')),
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'shown', 'not_shown')),
  decided_by  bigint REFERENCES members(id),
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, youtube_id)
);
CREATE INDEX IF NOT EXISTS member_videos_shown ON member_videos (decided_at DESC) WHERE status = 'shown';
-- The PBS Creators page lists members who chose it and have a video shown.
ALTER TABLE members ADD COLUMN IF NOT EXISTS creator_public boolean NOT NULL DEFAULT false;

-- Mailbox Day hauls: a few photos of the books that just arrived, linked to those books.
CREATE TABLE IF NOT EXISTS hauls (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  caption     text CHECK (char_length(caption) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS haul_books (
  haul_id  bigint NOT NULL REFERENCES hauls(id) ON DELETE CASCADE,
  work_id  bigint NOT NULL REFERENCES works(id),
  PRIMARY KEY (haul_id, work_id)
);
ALTER TABLE photos DROP CONSTRAINT IF EXISTS photos_purpose_check;
ALTER TABLE photos ADD CONSTRAINT photos_purpose_check CHECK (purpose IN ('post', 'spotlight', 'album', 'gathering', 'haul'));
ALTER TABLE photos ADD COLUMN IF NOT EXISTS haul_id bigint REFERENCES hauls(id) ON DELETE CASCADE;
-- Haul of the Week: a spotlight like the others (staff choose, or the most-liked shown haul).
ALTER TABLE spotlights DROP CONSTRAINT IF EXISTS spotlights_kind_check;
ALTER TABLE spotlights ADD CONSTRAINT spotlights_kind_check CHECK (kind IN ('member_week', 'book_day', 'book_week', 'book_month', 'topic_week', 'review_week', 'haul_week'));
ALTER TABLE requests ADD COLUMN IF NOT EXISTS great_job boolean NOT NULL DEFAULT false;  -- also added by 018 on the main branch
ALTER TABLE members ADD COLUMN IF NOT EXISTS profile_public boolean NOT NULL DEFAULT false;  -- also added by 017 on the main branch
ALTER TABLE spotlights ADD COLUMN IF NOT EXISTS haul_id bigint REFERENCES hauls(id) ON DELETE SET NULL;

-- The club map (Liese, Dec 16): the state each book was mailed to, kept as it was on the day it was
-- requested so a later move doesn't redraw a member's map. States only, never an address.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS ship_state char(2);
CREATE OR REPLACE FUNCTION requests_ship_state() RETURNS trigger AS $$
BEGIN
  IF NEW.ship_state IS NULL THEN
    SELECT state INTO NEW.ship_state FROM member_addresses WHERE member_id = NEW.requester_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS requests_ship_state ON requests;
CREATE TRIGGER requests_ship_state BEFORE INSERT ON requests FOR EACH ROW EXECUTE FUNCTION requests_ship_state();
UPDATE requests r SET ship_state = a.state FROM member_addresses a WHERE a.member_id = r.requester_id AND r.ship_state IS NULL;

-- Swap photos (Austin, Dec 16): "it arrived!" from the reader, "dropping it off" from the sender.
-- Held for staff like every photo. share_feed: the member chose to show it in Happy Swaps too.
ALTER TABLE photos DROP CONSTRAINT IF EXISTS photos_purpose_check;
ALTER TABLE photos ADD CONSTRAINT photos_purpose_check CHECK (purpose IN ('post', 'spotlight', 'album', 'gathering', 'haul', 'arrived', 'dropoff'));
ALTER TABLE photos ADD COLUMN IF NOT EXISTS request_id bigint;
ALTER TABLE photos ADD COLUMN IF NOT EXISTS share_feed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS photos_request ON photos (request_id) WHERE request_id IS NOT NULL;
-- Leave me off the Live Swap Map and Happy Swaps.
ALTER TABLE members ADD COLUMN IF NOT EXISTS swap_map_hidden boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS requests_mailed_at ON requests (mailed_at) WHERE mailed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS requests_closed_at ON requests (closed_at) WHERE closed_at IS NOT NULL;
