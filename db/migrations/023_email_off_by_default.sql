-- Liese, Dec 17: the Daily Digest and Wish List offer emails start OFF. Members turn them on in
-- My Account or Email choices. Only the default for new members changes; nobody's saved choice does.
ALTER TABLE members ALTER COLUMN digest_email SET DEFAULT false;
ALTER TABLE members ALTER COLUMN offer_email SET DEFAULT false;
