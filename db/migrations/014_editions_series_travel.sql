-- Launch list C23: editions, series, Order This Copy and Most Traveled Copies.

-- Which editions a wish will take. NULL means any edition (the default, and how every old wish imports).
ALTER TABLE wishes ADD COLUMN IF NOT EXISTS formats book_format[];

-- A copy's journey: when a member posts a book they received through the club, the new shelf copy
-- points back at the copy they received, and counts one more home.
ALTER TABLE posted_copies ADD COLUMN IF NOT EXISTS came_from bigint REFERENCES posted_copies(id);
ALTER TABLE posted_copies ADD COLUMN IF NOT EXISTS hops int NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS posted_copies_came_from ON posted_copies (came_from) WHERE came_from IS NOT NULL;
CREATE INDEX IF NOT EXISTS posted_copies_hops ON posted_copies (hops DESC, posted_at) WHERE hops > 0;

-- Series facts from the book sources (Open Library lists them on many editions).
ALTER TABLE book_metadata ADD COLUMN IF NOT EXISTS series text;
ALTER TABLE book_metadata ADD COLUMN IF NOT EXISTS series_no int;
CREATE INDEX IF NOT EXISTS works_series ON works (lower(series), series_no) WHERE series IS NOT NULL;

-- "Another edition was posted" emails, at most once per wish and copy.
CREATE TABLE IF NOT EXISTS edition_alerts (
  wish_id  bigint NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
  copy_id  bigint NOT NULL REFERENCES posted_copies(id),
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wish_id, copy_id)
);
