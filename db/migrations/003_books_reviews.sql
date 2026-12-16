-- Book details looked up by ISBN (Open Library, then Google Books; ISBNdb later), and member reviews.

-- One row per ISBN we've looked up, found or not, so each outside lookup happens once.
CREATE TABLE book_metadata (
  isbn               text PRIMARY KEY CHECK (isbn ~ '^[0-9]{13}$'),
  found              boolean NOT NULL,
  title              text,
  authors            text,            -- "First Author; Second Author"
  description        text,
  description_source text,            -- 'openlibrary' | 'googlebooks' | 'isbndb'; shown as a credit line
  cover_url          text,
  cover_source       text,
  publisher          text,
  published          text,            -- as given by the source ("2009", "May 2009")
  pages              int,
  fetched_at         timestamptz NOT NULL
);

-- Member ratings and reviews. Old reviews come from Len's export (legacy_id); nothing is copied from other sites.
CREATE TABLE reviews (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_id     bigint NOT NULL REFERENCES works(id),
  member_id   bigint NOT NULL REFERENCES members(id),
  rating      smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        text CHECK (char_length(body) <= 5000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz,
  hidden      boolean NOT NULL DEFAULT false,   -- hidden by staff; kept for the record
  legacy_id   bigint UNIQUE,
  UNIQUE (member_id, work_id)
);
CREATE INDEX ON reviews (work_id, created_at DESC) WHERE NOT hidden;

CREATE VIEW work_ratings AS
SELECT work_id, count(*)::int AS ratings, round(avg(rating)::numeric, 1) AS average
FROM reviews WHERE NOT hidden GROUP BY work_id;
