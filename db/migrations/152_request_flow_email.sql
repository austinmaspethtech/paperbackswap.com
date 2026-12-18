-- Dec 18: a sender's "requester asked me to cancel" emails the requester (not the sender). Same function as 150, one new branch.
CREATE OR REPLACE FUNCTION pbs_request_email() RETURNS trigger LANGUAGE plpgsql AS $$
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
  ELSIF NEW.status = 'canceled_by_requester' AND NEW.canceled_at_requester_ask THEN
    -- The sender canceled because the requester asked: tell the requester, not the sender.
    INSERT INTO email_outbox (member_id, template, data) VALUES (NEW.requester_id, 'request_canceled', jsonb_build_object('requestId', NEW.id, 'why', 'requester_asked'));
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
