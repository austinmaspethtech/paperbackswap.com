-- Nightly ledger check (launch list C21): one row per run, shown on the Staff Desk.
CREATE TABLE IF NOT EXISTS ledger_checks (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at        timestamptz NOT NULL DEFAULT now(),
  ok            boolean NOT NULL,
  problems      jsonb NOT NULL DEFAULT '[]',  -- [{ check, count, examples: [ids] }]
  credits_total bigint NOT NULL,              -- Book Credits on every Library Card
  credits_held  bigint NOT NULL,              -- credits held for open requests
  money_cents   bigint NOT NULL,              -- PBS Money held for members
  free_swaps    bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_checks_recent ON ledger_checks (ran_at DESC);
