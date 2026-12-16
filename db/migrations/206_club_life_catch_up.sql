-- 204_club_life.sql was changed after Neon had already applied it (the migration runner skips a file it
-- has run, by name). This repeats the later additions so every database has them. All statements are
-- safe to run again. Rule from now on: never edit a migration once any CI run has applied it; add a new one.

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
