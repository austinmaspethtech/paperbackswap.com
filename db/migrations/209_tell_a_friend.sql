-- Tell a friend (staff to-do #9): an invite email, one reminder, and a note back when the friend joins.
-- Every attempt is a row (even for an address that is already a member) so the daily and monthly caps can't be used to probe addresses.
CREATE TABLE friend_invites (
  id               bigserial PRIMARY KEY,
  member_id        bigint NOT NULL REFERENCES members(id),
  email            text NOT NULL,            -- lowercase; kept 90 days in this table, only to send the reminder and match a join
  base_email       text NOT NULL,            -- the address without +tags and dots, so variants of one inbox count once
  note             text,
  created_at       timestamptz NOT NULL,
  skipped          boolean NOT NULL DEFAULT false,  -- true: nothing was emailed (already a member, or invited lately)
  reminded_at      timestamptz,
  joined_member_id bigint REFERENCES members(id),
  joined_at        timestamptz
);
CREATE INDEX friend_invites_email_idx ON friend_invites (email);
CREATE INDEX friend_invites_base_idx ON friend_invites (base_email, created_at);
CREATE INDEX friend_invites_member_idx ON friend_invites (member_id, created_at);
