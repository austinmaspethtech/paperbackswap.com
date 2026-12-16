-- One-way switches for the site (launch list C19). 'sample_removed' is set when every Sample member,
-- book and post is cleared before the real import; after that the sample loader refuses to run.
CREATE TABLE IF NOT EXISTS site_flags (
  name    text PRIMARY KEY,
  set_at  timestamptz NOT NULL DEFAULT now(),
  note    text
);
