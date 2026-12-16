-- Forgiving book search: partial words, any order, spacing ("mocking bird" finds "Mockingbird"),
-- small typos, title or author. Trigram indexes keep it fast at catalog size (~558K books).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE works
  ADD COLUMN search_text text GENERATED ALWAYS AS (
    lower(regexp_replace(title || ' ' || author, '[^[:alnum:]]+', ' ', 'g'))) STORED,
  ADD COLUMN search_squashed text GENERATED ALWAYS AS (
    lower(regexp_replace(title || author, '[^[:alnum:]]+', '', 'g'))) STORED;

CREATE INDEX works_search_trgm ON works USING gin (search_text gin_trgm_ops);
CREATE INDEX works_squashed_trgm ON works USING gin (search_squashed gin_trgm_ops);
