-- Stamps, the Honor Roll, spotlights and Welcome Credits (rewards branch; numbers 200-249).
-- Stamps themselves are never stored: they're counted from swaps, reviews and posts each time,
-- so hiding spam or a fake swap takes its Stamps away with it. See docs/features/stamps-and-honor-roll.md.

-- "Helpful" marks on reviews, one per member per review.
CREATE TABLE IF NOT EXISTS review_helpful (
  review_id   bigint NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  member_id   bigint NOT NULL REFERENCES members(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, member_id)
);
CREATE INDEX IF NOT EXISTS review_helpful_by_time ON review_helpful (created_at);

-- "Thank you" marks on forum posts, one per member per post.
CREATE TABLE IF NOT EXISTS post_thanks (
  post_id     bigint NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  member_id   bigint NOT NULL REFERENCES members(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, member_id)
);
CREATE INDEX IF NOT EXISTS post_thanks_by_time ON post_thanks (created_at);

-- Staff picks for the spotlights. Without a pick, the site works one out from the club's own activity.
CREATE TABLE IF NOT EXISTS spotlights (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('member_week', 'book_day', 'book_week', 'book_month', 'topic_week', 'review_week')),
  period      date NOT NULL,                 -- the day, the Monday of the week, or the 1st of the month
  member_id   bigint REFERENCES members(id),
  work_id     bigint REFERENCES works(id),
  topic_id    bigint REFERENCES forum_topics(id),
  review_id   bigint REFERENCES reviews(id),
  note        text CHECK (char_length(note) <= 300),   -- a line from staff shown with the spotlight
  chosen_by   bigint NOT NULL REFERENCES members(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, period)
);

-- Welcome Credits. The sign-in branch (migration 100) adds the same two columns; IF NOT EXISTS
-- keeps either order safe. Only members who join on the new site are eligible.
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS bonus_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bonus_given_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_new_member_bonus_once ON ledger_entries (member_id) WHERE reason = 'new_member_bonus';

-- Counting quickly.
CREATE INDEX IF NOT EXISTS requests_closed ON requests (closed_at) WHERE status IN ('received', 'received_with_problem');
CREATE INDEX IF NOT EXISTS reviews_member ON reviews (member_id) WHERE NOT hidden;
