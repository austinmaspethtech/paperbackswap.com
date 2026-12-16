-- Launch list C26: friends, watching a forum topic, and a public member page (opt-in).
CREATE TABLE IF NOT EXISTS friends (
  member_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  friend_id   bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, friend_id),
  CHECK (member_id <> friend_id)
);

-- Email me when someone replies; one email until I've looked at the topic again.
CREATE TABLE IF NOT EXISTS topic_watches (
  member_id    bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  topic_id     bigint NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  seen_at      timestamptz NOT NULL DEFAULT now(),
  notified_at  timestamptz,
  PRIMARY KEY (member_id, topic_id)
);
CREATE INDEX IF NOT EXISTS topic_watches_topic ON topic_watches (topic_id);

-- Show my member page (nickname, member since, Stamps, Bookshelf) to other members. Off until chosen.
ALTER TABLE members ADD COLUMN IF NOT EXISTS profile_public boolean NOT NULL DEFAULT false;
