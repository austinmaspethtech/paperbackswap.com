-- Found by scripts/scale-test.mjs at full club size: a member's Bookshelf scanned every posted copy.
CREATE INDEX IF NOT EXISTS posted_copies_member ON posted_copies (member_id, posted_at DESC);
