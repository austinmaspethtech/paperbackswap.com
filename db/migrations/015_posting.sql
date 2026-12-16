-- Launch list C24: books with no ISBN, and pausing just the Bookshelf.

-- Books with no ISBN get a club number in the 29 range (an EAN-13 "in-store" prefix that no real
-- ISBN uses: ISBNs start 978 or 979), with a valid check digit so every ISBN path accepts it.
CREATE SEQUENCE IF NOT EXISTS club_book_numbers START 1;

-- Bookshelf-only hold: nobody can request your books, but your Wish List keeps working.
ALTER TABLE members ADD COLUMN IF NOT EXISTS shelf_hold boolean NOT NULL DEFAULT false;
