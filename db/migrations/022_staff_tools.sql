-- C28 Staff Desk tools: notes on a member, volunteer roles, Market shipping details, staff-edited book data.

-- Private notes staff keep on a member ("called her about the lost book, very kind"). Members never see them.
CREATE TABLE IF NOT EXISTS member_notes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  staff_id    bigint NOT NULL REFERENCES members(id),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 3 AND 2000),
  pinned      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  removed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS member_notes_member ON member_notes (member_id, created_at DESC);

-- Volunteer roles, as on the old site: Tour Guides (help new members in the forums),
-- Book Data (fix titles, authors and editions) and Game Moderators (look after the Games forum).
CREATE TABLE IF NOT EXISTS volunteer_roles (
  member_id   bigint NOT NULL REFERENCES members(id),
  role        text NOT NULL CHECK (role IN ('tour_guide', 'book_data', 'game_moderator')),
  granted_by  bigint NOT NULL REFERENCES members(id),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, role)
);

-- Market orders: how staff shipped them.
ALTER TABLE market_orders ADD COLUMN IF NOT EXISTS carrier text;
ALTER TABLE market_orders ADD COLUMN IF NOT EXISTS tracking text;

-- Staff-written book descriptions sit in book_metadata with description_source = 'staff'
-- and are never overwritten by an outside lookup (see src/server/metadata.js).

-- Box-O-Books desk: when staff last nudged a quiet trade.
ALTER TABLE box_trades ADD COLUMN IF NOT EXISTS nudged_at timestamptz;
