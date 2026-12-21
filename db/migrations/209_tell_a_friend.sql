-- Tell a friend (staff to-do #9): an invite email, one reminder, and a note back when the friend joins.
CREATE TABLE friend_invites (
  id               bigserial PRIMARY KEY,
  member_id        bigint NOT NULL REFERENCES members(id),
  email            text NOT NULL,            -- lowercase; kept only to send the reminder and match a join
  note             text,
  created_at       timestamptz NOT NULL,
  reminded_at      timestamptz,
  joined_member_id bigint REFERENCES members(id),
  joined_at        timestamptz,
  UNIQUE (member_id, email)
);
CREATE INDEX friend_invites_email_idx ON friend_invites (email);
