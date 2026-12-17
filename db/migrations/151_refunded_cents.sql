-- A part refund (membership schedule, Dec 17) gives back less than total_cents. Record what went back.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_cents bigint;
