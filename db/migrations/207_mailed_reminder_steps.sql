-- Reminders about a mailed book now come in up to three steps (days set in src/lib/rules.js MAILED_REMINDERS).
ALTER TABLE request_nudges DROP CONSTRAINT IF EXISTS request_nudges_kind_check;
ALTER TABLE request_nudges ADD CONSTRAINT request_nudges_kind_check
  CHECK (kind IN ('please_mail', 'did_it_arrive', 'did_it_arrive_2', 'did_it_arrive_3'));
