-- Launch list C25: notes on a request, and a book marked lost or canceled that arrives after all.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS requester_note text CHECK (char_length(requester_note) <= 500);
ALTER TABLE requests ADD COLUMN IF NOT EXISTS mail_note text CHECK (char_length(mail_note) <= 500);
-- When a requester said "it arrived after all" from My History (the old site's Transaction Archive).
ALTER TABLE requests ADD COLUMN IF NOT EXISTS arrived_late_at timestamptz;
