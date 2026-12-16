-- Personal messages between members, Requestor Conditions, forum edits, and more forums.

CREATE TABLE IF NOT EXISTS messages (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_id     bigint NOT NULL REFERENCES members(id),
  to_id       bigint NOT NULL REFERENCES members(id),
  request_id  bigint REFERENCES requests(id),       -- set when it's about a swap
  subject     text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz,
  deleted_by_sender    boolean NOT NULL DEFAULT false,
  deleted_by_recipient boolean NOT NULL DEFAULT false,
  hidden      boolean NOT NULL DEFAULT false,         -- hidden by staff after a report
  legacy_id   bigint,
  CHECK (from_id <> to_id)
);
CREATE INDEX IF NOT EXISTS messages_inbox ON messages (to_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_sent ON messages (from_id, created_at DESC);

-- Requestor Conditions: what a member's home is like (shown to requesters), and what they'd like
-- the books they receive to come from (shown to senders, who can decline if they can't meet it).
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS home_smoke_free boolean,      -- null: not said
  ADD COLUMN IF NOT EXISTS home_pet_free   boolean,
  ADD COLUMN IF NOT EXISTS want_smoke_free boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS want_pet_free   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS condition_note  text CHECK (char_length(condition_note) <= 300),
  ADD COLUMN IF NOT EXISTS forum_signature text CHECK (char_length(forum_signature) <= 200);

ALTER TABLE forum_posts
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS removed_by_author boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS forum_posts_member ON forum_posts (member_id, created_at DESC);

-- More of the old site's forums (it had about 40; the busiest were Games and members' thoughts).
INSERT INTO forums (slug, name, blurb, sort) VALUES
  ('thoughts', 'Club members’ thoughts', 'Anything on your mind about the club.', 5),
  ('mystery', 'Mystery and thrillers', 'Whodunits, cozies and page-turners.', 6),
  ('romance', 'Romance', 'Love stories of every kind.', 7),
  ('scifi', 'Science fiction and fantasy', 'Other worlds and far futures.', 8),
  ('christian', 'Christian fiction and faith', 'Books of faith and inspiration.', 9),
  ('kids', 'Children’s and young adult', 'Books for young readers, and the grown-ups who love them.', 10),
  ('nonfiction', 'Nonfiction', 'History, biography, memoir and more.', 11),
  ('audio', 'Audiobooks', 'Books on CD and the narrators we love.', 12),
  ('bookclubs', 'Book clubs and reading challenges', 'Read along with other members.', 13),
  ('feedback', 'Ideas for PaperBackSwap', 'How could the club be better?', 14)
ON CONFLICT (slug) DO NOTHING;
