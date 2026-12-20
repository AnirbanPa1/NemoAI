CREATE UNIQUE INDEX IF NOT EXISTS budget_alert_scope
  ON records (owner, (data->>'budgetId'), (data->>'month'), (data->>'threshold'))
  WHERE kind = 'budget_alert';

CREATE TABLE IF NOT EXISTS notification_devices (
  id uuid PRIMARY KEY,
  owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS notification_devices_owner ON notification_devices(owner);
CREATE TABLE IF NOT EXISTS notification_deliveries (
  event uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  device uuid NOT NULL REFERENCES notification_devices(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  next_check timestamptz NOT NULL DEFAULT now(),
  ticket text,
  PRIMARY KEY (event, device)
);
CREATE INDEX IF NOT EXISTS notification_deliveries_due ON notification_deliveries(next_check) WHERE status IN ('queued','accepted');
ALTER TABLE notification_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON accounts, records, statement_files, turns, ai_usage, notification_devices, notification_deliveries FROM %I', api_role);
  END LOOP;
END
$$;
REVOKE ALL ON accounts, records, statement_files, turns, ai_usage, notification_devices, notification_deliveries FROM PUBLIC;
