-- Unique Wish (Liese, Dec 16): a book only 1 or 2 members were wishing for (the Library Sale Helper's
-- UNIQUE_MAX), counted when it is requested, so filling it earns a Stamp once it arrives.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS unique_wish boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION requests_unique_wish() RETURNS trigger AS $$
DECLARE w bigint; n int;
BEGIN
  SELECT e.work_id INTO w FROM posted_copies pc JOIN editions e ON e.isbn = pc.isbn WHERE pc.id = NEW.copy_id;
  SELECT count(*) INTO n FROM wishes WHERE work_id = w;
  NEW.unique_wish := n BETWEEN 1 AND 2
    AND EXISTS (SELECT 1 FROM wishes WHERE work_id = w AND member_id = NEW.requester_id);
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS requests_unique_wish ON requests;
CREATE TRIGGER requests_unique_wish BEFORE INSERT ON requests FOR EACH ROW EXECUTE FUNCTION requests_unique_wish();
