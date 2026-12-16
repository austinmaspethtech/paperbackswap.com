-- Launch list C22: browsing by genre and Just Posted, and saved searches with email alerts.
CREATE INDEX IF NOT EXISTS works_genre ON works (genre, title);
CREATE INDEX IF NOT EXISTS posted_copies_recent ON posted_copies (posted_at DESC) WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS saved_searches (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  q           text CHECK (char_length(q) <= 120),
  genre       text,
  format      text CHECK (format IN ('paperback', 'hardcover', 'audio_cd', 'other')),
  notify      boolean NOT NULL DEFAULT true,  -- email me when a matching book is posted
  checked_at  timestamptz NOT NULL,           -- alerts cover books posted after this
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (q IS NOT NULL OR genre IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS saved_searches_once ON saved_searches (member_id, coalesce(q, ''), coalesce(genre, ''), coalesce(format, ''));
