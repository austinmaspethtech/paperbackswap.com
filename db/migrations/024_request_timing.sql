-- Liese, Dec 17 (second email): a new request reaches the sender an hour later (a personal message skips the wait);
-- once the sender has opened or printed the address the requester can no longer cancel; and a book nobody marks
-- received, for a requester who has stopped logging in, is marked received by the system after reminder emails.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS sender_sees_at    timestamptz;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS address_viewed_at timestamptz;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS login_notices     int NOT NULL DEFAULT 0;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS last_notice_at    timestamptz;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS received_by_system boolean NOT NULL DEFAULT false;
