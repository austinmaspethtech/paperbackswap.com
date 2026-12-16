-- Kiosk payments (Stripe, test mode), memberships over time, gift certificates, Printable Postage
-- (EasyPost, test mode) and email delivery (Postmark, test mode). Migration numbers 150-199 belong
-- to this part of the build.

-- ---------- Kiosk payments ----------
-- One row per Kiosk purchase. The effect on balances is in ledger_entries (external_ref 'payment:<id>'),
-- memberships, subscriptions or gift_certificates, each pointing back here.
CREATE TABLE payments (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id     bigint NOT NULL REFERENCES members(id),
  item          text NOT NULL CHECK (item IN ('standard', 'limited', 'upgrade', 'credits', 'money', 'box_o_books', 'book_journal', 'gift')),
  quantity      int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100),
  price_cents   int NOT NULL CHECK (price_cents >= 0),   -- the item(s), before the Kiosk fee
  fee_cents     int NOT NULL CHECK (fee_cents >= 0),     -- flat Kiosk fee
  total_cents   int NOT NULL CHECK (total_cents > 0),
  details       jsonb NOT NULL DEFAULT '{}',              -- gift recipient, top-up amount, etc.
  method        text NOT NULL CHECK (method IN ('card', 'test_card', 'pbs_money')),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded', 'canceled')),
  provider_ref  text,                                     -- Stripe Checkout Session id
  provider_payment text,                                  -- Stripe PaymentIntent id (for refunds)
  created_at    timestamptz NOT NULL DEFAULT now(),
  paid_at       timestamptz,
  refunded_at   timestamptz,
  refund_note   text
);
CREATE INDEX ON payments (member_id, created_at DESC);
CREATE INDEX ON payments (status, created_at);
CREATE UNIQUE INDEX payments_provider_once ON payments (provider_ref) WHERE provider_ref IS NOT NULL;

ALTER TABLE memberships ADD COLUMN IF NOT EXISTS payment_id bigint REFERENCES payments(id);
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'kiosk'; -- 'kiosk', 'gift', 'staff', 'import', 'sample'
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS payment_id bigint REFERENCES payments(id);

-- Renewal reminders (30 and 7 days ahead) and the "your membership has ended" note, sent once each.
CREATE TABLE membership_notices (
  membership_id bigint NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('renew_30', 'renew_7', 'ended')),
  sent_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (membership_id, kind)
);

-- Wishes moved to the Reminder List when a membership gets smaller (docs/questions.md #8).
-- Renewing within 14 days puts them back in their old place.
CREATE TABLE parked_wishes (
  member_id    bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  work_id      bigint NOT NULL REFERENCES works(id),
  added_at     timestamptz NOT NULL,       -- the original place-in-line key
  auto_request boolean NOT NULL DEFAULT false,
  parked_at    timestamptz NOT NULL,
  PRIMARY KEY (member_id, work_id)
);

-- ---------- Gift certificates ----------
CREATE TABLE gift_certificates (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id    bigint NOT NULL UNIQUE REFERENCES payments(id),
  kind          text NOT NULL CHECK (kind IN ('credits_5', 'credits_10', 'limited_year', 'standard_year', 'money')),
  money_cents   int CHECK (money_cents IS NULL OR money_cents > 0),
  code_hash     text NOT NULL UNIQUE,      -- SHA-256 of the code; the code itself is only in the emails
  code_last4    text NOT NULL,
  from_name     text NOT NULL CHECK (char_length(from_name) <= 60),
  to_name       text CHECK (char_length(to_name) <= 60),
  to_email      citext NOT NULL,
  note          text CHECK (char_length(note) <= 500),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'void')),
  redeemed_by   bigint REFERENCES members(id),
  redeemed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE gift_redeem_tries (
  member_id  bigint NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  tried_at   timestamptz NOT NULL
);
CREATE INDEX ON gift_redeem_tries (member_id, tried_at);

-- ---------- Printable Postage ----------
CREATE TABLE postage_labels (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id    bigint NOT NULL REFERENCES requests(id),
  member_id     bigint NOT NULL REFERENCES members(id),   -- the sender who bought it
  service       text NOT NULL CHECK (service IN ('media_mail', 'ground_advantage')),
  ounces        numeric(5,1) NOT NULL CHECK (ounces > 0 AND ounces <= 1120),
  postage_cents int NOT NULL CHECK (postage_cents > 0),
  fee_cents     int NOT NULL CHECK (fee_cents >= 0),      -- 55c, or 0 for a courtesy fee
  courtesy      boolean NOT NULL DEFAULT false,
  provider      text NOT NULL,                            -- 'easypost-test' or 'stand-in'
  shipment_ref  text,                                     -- EasyPost shipment id
  tracking      text,
  label_url     text,                                     -- EasyPost's copy (expires)
  label_key     text,                                     -- our copy in Cloudflare R2, when the bucket is connected
  status        text NOT NULL DEFAULT 'bought' CHECK (status IN ('bought', 'in_transit', 'delivered', 'void_requested', 'void')),
  free_swap     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  voided_at     timestamptz
);
CREATE INDEX ON postage_labels (request_id);
CREATE INDEX ON postage_labels (member_id, created_at DESC);
CREATE UNIQUE INDEX one_live_label_per_request ON postage_labels (request_id) WHERE status IN ('bought', 'in_transit', 'delivered', 'void_requested');
CREATE INDEX ON postage_labels (tracking);

-- ---------- Email ----------
-- The outbox is the one queue for every email. Rows are rendered and sent (or held in test mode) by
-- deliverOutbox() in src/server/email.js.
ALTER TABLE email_outbox
  ADD COLUMN IF NOT EXISTS to_email   citext,          -- for people who aren't members yet (gift certificates)
  ADD COLUMN IF NOT EXISTS status     text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'held', 'skipped', 'blocked', 'failed')),
  ADD COLUMN IF NOT EXISTS subject    text,
  ADD COLUMN IF NOT EXISTS reason     text,            -- why held, skipped or failed
  ADD COLUMN IF NOT EXISTS provider_id text,           -- Postmark MessageID
  ADD COLUMN IF NOT EXISTS attempts   int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sent_at    timestamptz;
CREATE INDEX IF NOT EXISTS email_outbox_pending ON email_outbox (id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS email_outbox_member ON email_outbox (member_id, created_at DESC);

-- Email choices beyond digest_email and offer_email (migration 007). Essential emails (sign-in codes,
-- requests to answer, receipts, cancellations) can't be turned off, only blocked by a bounce.
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS swap_email     boolean NOT NULL DEFAULT true,   -- mailed, did it arrive, Wish Granted
  ADD COLUMN IF NOT EXISTS reminder_email boolean NOT NULL DEFAULT true,   -- Reminder List alerts
  ADD COLUMN IF NOT EXISTS message_email  boolean NOT NULL DEFAULT true,   -- personal messages
  ADD COLUMN IF NOT EXISTS email_token    uuid NOT NULL DEFAULT gen_random_uuid(); -- one-click unsubscribe links
CREATE UNIQUE INDEX IF NOT EXISTS members_email_token ON members (email_token);

-- Addresses we must not send to: hard bounces, spam complaints, and addresses Postmark has suppressed.
-- This is what keeps the old site's "blocked emails" problem from coming back.
CREATE TABLE blocked_emails (
  email       citext PRIMARY KEY,
  reason      text NOT NULL,          -- 'hard_bounce', 'spam_complaint', 'manual_suppression', 'inactive', 'staff'
  details     text,
  blocked_at  timestamptz NOT NULL DEFAULT now()
);

-- Daily jobs run once per day (digest, renewal reminders, trimming wishes).
CREATE TABLE daily_runs (
  job      text NOT NULL,
  day      date NOT NULL,
  ran_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job, day)
);

-- Swap emails come straight from the requests table, so every way a request moves (member, staff,
-- sweep) sends the right note without each code path remembering to. The importer sets
-- pbs.no_email = 'on' so old history doesn't send anything.
CREATE FUNCTION pbs_request_email() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  granted boolean;
BEGIN
  IF coalesce(current_setting('pbs.no_email', true), '') = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'requested' THEN
      INSERT INTO email_outbox (member_id, template, data) VALUES (NEW.sender_id, 'request_to_answer', jsonb_build_object('requestId', NEW.id));
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'mailed' THEN
    SELECT EXISTS (SELECT 1 FROM wish_offers o WHERE o.copy_id = NEW.copy_id AND o.member_id = NEW.requester_id AND o.status = 'accepted') INTO granted;
    INSERT INTO email_outbox (member_id, template, data)
      VALUES (NEW.requester_id, CASE WHEN granted THEN 'wish_granted' ELSE 'book_mailed' END, jsonb_build_object('requestId', NEW.id));
  ELSIF NEW.status IN ('declined', 'expired', 'canceled_by_sender') THEN
    INSERT INTO email_outbox (member_id, template, data) VALUES (NEW.requester_id, 'request_canceled', jsonb_build_object('requestId', NEW.id, 'why', NEW.status::text));
  ELSIF NEW.status = 'canceled_by_requester' AND OLD.status IN ('accepted', 'requested') THEN
    INSERT INTO email_outbox (member_id, template, data) VALUES (NEW.sender_id, 'request_withdrawn', jsonb_build_object('requestId', NEW.id));
  ELSIF NEW.status = 'lost' THEN
    INSERT INTO email_outbox (member_id, template, data) VALUES
      (NEW.requester_id, 'book_lost', jsonb_build_object('requestId', NEW.id, 'side', 'requester')),
      (NEW.sender_id, 'book_lost', jsonb_build_object('requestId', NEW.id, 'side', 'sender'));
  ELSIF NEW.status IN ('received', 'received_with_problem') THEN
    INSERT INTO email_outbox (member_id, template, data) VALUES (NEW.sender_id, 'book_received', jsonb_build_object('requestId', NEW.id, 'problem', NEW.status = 'received_with_problem'));
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER requests_email AFTER INSERT OR UPDATE OF status ON requests
  FOR EACH ROW EXECUTE FUNCTION pbs_request_email();

-- Reminders sent for a request (please mail, did it arrive), once each.
CREATE TABLE request_nudges (
  request_id bigint NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('please_mail', 'did_it_arrive')),
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, kind)
);
