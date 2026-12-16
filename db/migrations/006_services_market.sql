-- Club Wish List, Box-O-Books, Book Journal and the PBS Market.

-- Paid yearly services from the Kiosk ($8/yr each). Staff can grant them until Kiosk payments exist.
CREATE TABLE subscriptions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  service     text NOT NULL CHECK (service IN ('box_o_books', 'book_journal')),
  starts_on   date NOT NULL,
  ends_on     date NOT NULL CHECK (ends_on > starts_on),
  source      text NOT NULL DEFAULT 'kiosk'   -- 'kiosk', 'staff', 'import', 'sample'
);
CREATE INDEX ON subscriptions (member_id, service, ends_on DESC);

-- Box-O-Books: a box for a box. No credits change hands. Either side can say no.
CREATE TABLE box_listings (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  book_count  int NOT NULL CHECK (book_count BETWEEN 2 AND 100),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'traded', 'withdrawn')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON box_listings (status, created_at DESC);

CREATE TABLE box_trades (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id    bigint NOT NULL REFERENCES box_listings(id),
  owner_id      bigint NOT NULL REFERENCES members(id),
  offerer_id    bigint NOT NULL REFERENCES members(id),
  offer         text NOT NULL CHECK (char_length(offer) BETWEEN 1 AND 2000),  -- what the offerer's box holds
  status        text NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'accepted', 'declined', 'withdrawn', 'complete')),
  owner_mailed_at   timestamptz,
  offerer_mailed_at timestamptz,
  owner_rating      smallint CHECK (owner_rating BETWEEN 1 AND 5),    -- owner's feedback on the box they got
  offerer_rating    smallint CHECK (offerer_rating BETWEEN 1 AND 5),
  owner_feedback    text,
  offerer_feedback  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_id <> offerer_id)
);
CREATE INDEX ON box_trades (owner_id, status);
CREATE INDEX ON box_trades (offerer_id, status);
CREATE UNIQUE INDEX one_live_offer_per_member ON box_trades (listing_id, offerer_id) WHERE status IN ('offered', 'accepted');

-- Book Journal: a private reading log. (What the old $8 service included is unconfirmed; see docs/questions.md #20.)
CREATE TABLE journal_entries (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  work_id     bigint REFERENCES works(id),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  author      text,
  finished_on date,
  rating      smallint CHECK (rating BETWEEN 1 AND 5),
  notes       text CHECK (char_length(notes) <= 5000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON journal_entries (member_id, finished_on DESC NULLS LAST, id DESC);

-- PBS Market: new, overstock and Member Appreciation Books, paid with PBS Money.
CREATE TABLE market_items (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  isbn        text CHECK (isbn ~ '^[0-9]{13}$'),
  title       text NOT NULL,
  author      text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('new', 'overstock', 'mab')),
  price_cents int NOT NULL CHECK (price_cents > 0),
  stock       int NOT NULL CHECK (stock >= 0),
  active      boolean NOT NULL DEFAULT true,
  blurb       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON market_items (active, kind);

CREATE TABLE market_orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   bigint NOT NULL REFERENCES members(id),
  item_id     bigint NOT NULL REFERENCES market_items(id),
  quantity    int NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  price_cents int NOT NULL,          -- each, at the time of the order
  fee_cents   int NOT NULL,          -- Kiosk transaction fee
  status      text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'shipped', 'canceled')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  shipped_at  timestamptz
);
CREATE INDEX ON market_orders (member_id, created_at DESC);
CREATE INDEX ON market_orders (status, created_at);

-- Lets a ledger entry point at a Market order.
ALTER TABLE ledger_entries ADD COLUMN market_order_id bigint REFERENCES market_orders(id);
