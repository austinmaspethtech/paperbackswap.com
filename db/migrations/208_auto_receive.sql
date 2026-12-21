-- Auto-received books (Liese, Dec 21). The system marks a mailed book received on the system action date if the
-- requester has not logged in for 14 days before it, or if USPS scanned it delivered before it.
-- delivered_scan_at: the first "delivered" scan from the carrier (EasyPost tracker webhook) for a PBS-postage label.
-- auto_receive_reason: why the system marked it received ('inactive' or 'delivered_scan'); kept after staff undo it.
-- auto_receive_blocked: staff undid an auto-receive (the member disputes it), so the system never auto-receives it again.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS delivered_scan_at timestamptz;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS auto_receive_reason text CHECK (auto_receive_reason IN ('inactive', 'delivered_scan'));
ALTER TABLE requests ADD COLUMN IF NOT EXISTS auto_receive_blocked boolean NOT NULL DEFAULT false;
UPDATE requests SET auto_receive_reason = 'inactive' WHERE received_by_system AND auto_receive_reason IS NULL;
