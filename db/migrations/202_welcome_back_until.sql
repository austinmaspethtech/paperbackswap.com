-- Settings staff can change from the Staff Desk. First one: the last day of the Welcome Back credit.
CREATE TABLE IF NOT EXISTS site_settings (
  name        text PRIMARY KEY,
  value       text,
  updated_by  bigint REFERENCES members(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
