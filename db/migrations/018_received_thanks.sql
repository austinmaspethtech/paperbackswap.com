-- Liese's review (Dec 16): marking a book received offers a positive-only "extra great job" mark
-- (no star ratings of members). Thank-you notes live in thank_notes (migration 203).
ALTER TABLE requests ADD COLUMN IF NOT EXISTS great_job boolean NOT NULL DEFAULT false;
