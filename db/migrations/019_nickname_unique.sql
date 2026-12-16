-- Nicknames are unique whatever their capitals ("Rosa" and "rosa" are one nickname), because members
-- sign in with them (Liese's review, Dec 16). Members without one choose one at their next sign-in.
CREATE UNIQUE INDEX IF NOT EXISTS members_nickname_lower ON members (lower(nickname)) WHERE nickname IS NOT NULL;
