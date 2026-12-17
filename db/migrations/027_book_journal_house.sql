-- Book Journal as a house catalogue (Liese, Dec 17): a private list of the books in a member's home, with where each one is
-- kept and who it's lent to. Private to the member; staff don't use it for anything.
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS location text CHECK (char_length(location) <= 80);
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS lent_to text CHECK (char_length(lent_to) <= 80);
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS lent_on date;
