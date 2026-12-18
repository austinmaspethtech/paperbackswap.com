-- Liese, Dec 17 (approved Dec 18): a Limited year's 30 Free Swaps expire when that membership year ends;
-- renewing grants 30 more. Only years bought on this site carry a grant, so imported members keep the Free
-- Swaps they came with (they expire only from their first renewal here).
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS free_swaps_granted integer NOT NULL DEFAULT 0;
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS free_swaps_expired_at timestamptz;
-- Liese, Dec 17 (approved Dec 18): members pick favorite genres, and at that moment are offered the Daily
-- Digest and Wish List offer emails with the box already ticked (one chance, easy to untick). Defaults stay off
-- (migration 023). Imported members are never offered it pre-ticked.
ALTER TABLE members ADD COLUMN IF NOT EXISTS favorite_genres text[] NOT NULL DEFAULT '{}';
ALTER TABLE members ADD COLUMN IF NOT EXISTS genre_email_asked boolean NOT NULL DEFAULT false;
