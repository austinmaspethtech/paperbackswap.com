-- Forums, questions to the team, staff roles and an audit log of every staff action.

ALTER TABLE members ADD COLUMN is_staff boolean NOT NULL DEFAULT false;

CREATE TABLE forums (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        text NOT NULL UNIQUE,
  name        text NOT NULL,
  blurb       text,
  sort        int NOT NULL DEFAULT 0
);
INSERT INTO forums (slug, name, blurb, sort) VALUES
  ('reading', 'What are you reading?', 'Talk about the books on your nightstand.', 1),
  ('swapping', 'Swapping help', 'Questions about requests, mailing and credits.', 2),
  ('games', 'Games', 'Book games and just-for-fun threads.', 3),
  ('hello', 'Say hello', 'New here? Introduce yourself.', 4);

CREATE TABLE forum_topics (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  forum_id    bigint NOT NULL REFERENCES forums(id),
  member_id   bigint NOT NULL REFERENCES members(id),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_post_at timestamptz NOT NULL DEFAULT now(),
  locked      boolean NOT NULL DEFAULT false,
  hidden      boolean NOT NULL DEFAULT false
);
CREATE INDEX ON forum_topics (forum_id, last_post_at DESC) WHERE NOT hidden;

CREATE TABLE forum_posts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic_id    bigint NOT NULL REFERENCES forum_topics(id),
  member_id   bigint NOT NULL REFERENCES members(id),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  hidden      boolean NOT NULL DEFAULT false
);
CREATE INDEX ON forum_posts (topic_id, created_at);

-- "Ask the team" from the Help page. Guests can ask too (with an email to answer).
CREATE TABLE support_tickets (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint REFERENCES members(id),
  reply_to    citext,
  subject     text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 150),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  staff_note  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz,
  CHECK (member_id IS NOT NULL OR reply_to IS NOT NULL)
);
CREATE INDEX ON support_tickets (status, created_at);

-- Every staff change: who, what, to whom, and why. Never edited or deleted.
CREATE TABLE staff_actions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id    bigint NOT NULL REFERENCES members(id),
  action      text NOT NULL,
  member_id   bigint REFERENCES members(id),
  target      text,
  note        text NOT NULL CHECK (char_length(note) >= 3),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON staff_actions (member_id, created_at DESC);
