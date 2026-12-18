-- Dec 18: Directed Delivery, Instant Credit, adding books to a request, and "the requester asked me to cancel".
-- Books added to a request in its first hour share the first request's bundle_id, so the sender sees one request.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS bundle_id bigint REFERENCES requests(id);
-- Set when the sender was credited on marking the book mailed (Printable Postage + a good sending record).
ALTER TABLE requests ADD COLUMN IF NOT EXISTS instant_credit_at timestamptz;
-- Set when the sender canceled because the requester asked them to.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS canceled_at_requester_ask boolean NOT NULL DEFAULT false;
-- A sender's switch for Instant Credit (on unless they turn it off on My Account).
ALTER TABLE members ADD COLUMN IF NOT EXISTS instant_credit_on boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS requests_bundle ON requests (bundle_id) WHERE bundle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS requests_sender_closed ON requests (sender_id, status);
