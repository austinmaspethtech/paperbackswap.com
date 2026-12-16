-- New PaperBackSwap core schema (Postgres 16+). Money in whole cents. See docs/architecture.md.

CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE membership_level AS ENUM ('standard', 'limited', 'alacarte');
CREATE TYPE book_format AS ENUM ('paperback', 'hardcover', 'audio_cd', 'other');
CREATE TYPE request_status AS ENUM (
  'requested', 'accepted', 'mailed', 'received', 'received_with_problem',
  'declined', 'expired', 'canceled_by_requester', 'canceled_by_sender', 'lost'
);
CREATE TYPE ledger_kind AS ENUM ('credit', 'free_swap', 'money_cents');

CREATE TABLE members (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legacy_id       bigint UNIQUE,                 -- member ID on the old system
  email           citext NOT NULL UNIQUE,
  password_hash   text,                          -- migrated hash; re-hashed with Argon2id on first sign-in
  password_scheme text NOT NULL DEFAULT 'argon2id',
  first_name      text NOT NULL,
  last_name       text NOT NULL,
  nickname        text UNIQUE,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'closed')),
  joined_on       date NOT NULL DEFAULT current_date,
  vacation_hold   boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Kept apart from members so fewer queries ever touch a home address.
CREATE TABLE member_addresses (
  member_id   bigint PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  line1       text NOT NULL,
  line2       text,
  city        text NOT NULL,
  state       char(2) NOT NULL,
  zip         text NOT NULL,
  military    boolean NOT NULL DEFAULT false, -- APO/FPO
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  level       membership_level NOT NULL,
  starts_on   date NOT NULL,
  ends_on     date,                             -- null for A la Carte
  CHECK (ends_on IS NULL OR ends_on > starts_on)
);
CREATE INDEX ON memberships (member_id, starts_on DESC);

CREATE TABLE works (                             -- one "book" across all its editions
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  author      text NOT NULL,
  genre       text,
  series      text,
  series_no   int,
  search      tsvector GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || author)) STORED
);
CREATE INDEX ON works USING gin (search);

CREATE TABLE editions (
  isbn        text PRIMARY KEY CHECK (isbn ~ '^[0-9]{13}$'), -- stored as ISBN-13
  work_id     bigint NOT NULL REFERENCES works(id),
  format      book_format NOT NULL,
  weight_oz   numeric(5,1),
  large_print boolean NOT NULL DEFAULT false
);
CREATE INDEX ON editions (work_id);

CREATE TABLE posted_copies (                     -- a book on a member's Bookshelf
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  isbn        text NOT NULL REFERENCES editions(isbn),
  condition_note text,
  posted_at   timestamptz NOT NULL DEFAULT now(),
  removed_at  timestamptz
);
CREATE INDEX ON posted_copies (isbn) WHERE removed_at IS NULL;

CREATE TABLE wishes (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id    bigint NOT NULL REFERENCES members(id),
  work_id      bigint NOT NULL REFERENCES works(id),
  added_at     timestamptz NOT NULL,             -- the place-in-line key; kept through holds
  on_hold      boolean NOT NULL DEFAULT false,
  auto_request boolean NOT NULL DEFAULT false,
  not_now_used boolean NOT NULL DEFAULT false,   -- "Not Now" allowed once per book
  UNIQUE (member_id, work_id)
);
CREATE INDEX wishes_line ON wishes (work_id, added_at, id) WHERE NOT on_hold;

CREATE TABLE requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  copy_id       bigint NOT NULL REFERENCES posted_copies(id),
  requester_id  bigint NOT NULL REFERENCES members(id),
  sender_id     bigint NOT NULL REFERENCES members(id),
  status        request_status NOT NULL DEFAULT 'requested',
  credits_held  int NOT NULL CHECK (credits_held IN (1, 2)),
  requested_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at   timestamptz,
  mail_by       date,
  mailed_at     timestamptz,
  closed_at     timestamptz,
  tracking      text,
  CHECK (requester_id <> sender_id)
);
CREATE INDEX ON requests (requester_id, status);
CREATE INDEX ON requests (sender_id, status);
-- One open request per copy.
CREATE UNIQUE INDEX one_open_request_per_copy ON requests (copy_id)
  WHERE status IN ('requested', 'accepted', 'mailed');

-- Every change to credits, Free Swaps or PBS Money. Balances are sums of this table.
CREATE TABLE ledger_entries (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  kind        ledger_kind NOT NULL,
  amount      bigint NOT NULL CHECK (amount <> 0),
  reason      text NOT NULL,     -- 'opening_balance', 'request_hold', 'request_return', 'mailed_credit', 'purchase', 'swap_fee', ...
  request_id  bigint REFERENCES requests(id),
  external_ref text,             -- Stripe payment id, EasyPost label id, legacy row id
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ledger_entries (member_id, kind);
CREATE UNIQUE INDEX ledger_external_once ON ledger_entries (external_ref, kind) WHERE external_ref IS NOT NULL;

CREATE VIEW member_balances AS
SELECT m.id AS member_id,
       COALESCE(SUM(l.amount) FILTER (WHERE l.kind = 'credit'), 0)      AS credits,
       COALESCE(SUM(l.amount) FILTER (WHERE l.kind = 'free_swap'), 0)   AS free_swaps,
       COALESCE(SUM(l.amount) FILTER (WHERE l.kind = 'money_cents'), 0) AS money_cents
FROM members m LEFT JOIN ledger_entries l ON l.member_id = m.id
GROUP BY m.id;
