-- Liese's review (Dec 16): marking a book received offers a thank-you note to the sender and a
-- positive-only "extra great job" mark (no star ratings of members).
ALTER TABLE requests ADD COLUMN IF NOT EXISTS thank_note text CHECK (char_length(thank_note) <= 500);
ALTER TABLE requests ADD COLUMN IF NOT EXISTS great_job boolean NOT NULL DEFAULT false;
