-- Liese, Dec 17: the two old forums that matter most: the Book Bazaar, and Current Affairs and Politics.
-- Politics is allowed only in that one forum (with a relaxed courtesy rule) so the others stay pleasant.
-- Some forums are members only: guests, and so search engines, never see them.
ALTER TABLE forums ADD COLUMN IF NOT EXISTS members_only boolean NOT NULL DEFAULT false;
INSERT INTO forums (slug, name, blurb, sort, members_only) VALUES
  ('bazaar', 'The Book Bazaar', 'A place for book finds and bargains, and the books members are excited about.', 19, false),
  ('politics', 'Current Affairs and Politics', 'The one place for politics and the news. The usual courtesy rule is relaxed here; politics isn’t allowed in any other forum. Members only.', 20, true)
ON CONFLICT (slug) DO NOTHING;
