-- Welcome back for imported members, emoji reactions, photos in posts (held for the team to approve),
-- pictures on spotlights, and a Member Blogs forum. Rewards range 200-249.

-- Welcome back: set the first time an imported member (legacy_id) signs in to the new site.
ALTER TABLE members ADD COLUMN IF NOT EXISTS welcomed_back_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_welcome_back_once ON ledger_entries (member_id) WHERE reason = 'welcome_back';

-- Emoji reactions on forum posts and reviews. A fixed set (src/lib/community-fun.js); one of each per member.
CREATE TABLE IF NOT EXISTS reactions (
  kind        text NOT NULL CHECK (kind IN ('post', 'review')),
  target_id   bigint NOT NULL,
  member_id   bigint NOT NULL REFERENCES members(id),
  emoji       text NOT NULL CHECK (emoji IN ('like', 'love', 'laugh', 'wow', 'sad', 'books')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, target_id, member_id, emoji)
);
CREATE INDEX IF NOT EXISTS reactions_target ON reactions (kind, target_id);

-- Photos. Kept in the database (small, resized in the browser before upload) until Cloudflare R2 is set up.
-- Members' photos wait for the team ('pending') before anyone else sees them. Staff spotlight photos are approved.
CREATE TABLE IF NOT EXISTS photos (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),     -- who uploaded it
  purpose     text NOT NULL CHECK (purpose IN ('post', 'spotlight')),
  post_id     bigint REFERENCES forum_posts(id) ON DELETE CASCADE,
  mime        text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes       bytea NOT NULL CHECK (octet_length(bytes) <= 600000),
  alt         text CHECK (char_length(alt) <= 200),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'removed')),
  reviewed_by bigint REFERENCES members(id),
  reviewed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS photos_post ON photos (post_id);
CREATE INDEX IF NOT EXISTS photos_pending ON photos (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS photos_member ON photos (member_id, created_at);

ALTER TABLE spotlights ADD COLUMN IF NOT EXISTS photo_id bigint REFERENCES photos(id);

-- Member Blogs: each topic is one member's blog post; replies are comments.
INSERT INTO forums (slug, name, blurb, sort)
SELECT 'blogs', 'Member Blogs', 'Longer pieces by members: reading diaries, book lists, how you got hooked on a series.', 0
WHERE NOT EXISTS (SELECT 1 FROM forums WHERE slug = 'blogs');
