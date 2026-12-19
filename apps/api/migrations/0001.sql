CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  profile jsonb NOT NULL DEFAULT '{}',
  preferences jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS records (
  id uuid PRIMARY KEY,
  owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS record_owner_kind ON records(owner, kind, created_at DESC, id);
ALTER TABLE records ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
CREATE UNIQUE INDEX IF NOT EXISTS budget_by_scope ON records(owner, (data->>'month'), coalesce(data->>'category', '')) WHERE kind='budget';
CREATE UNIQUE INDEX IF NOT EXISTS statement_by_hash ON records(owner, (data->>'hash')) WHERE kind='statement';
CREATE INDEX IF NOT EXISTS transactions_by_date ON records(owner, (data->>'date')) WHERE kind='transaction';
CREATE TABLE IF NOT EXISTS statement_files (
  id uuid PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
  content bytea NOT NULL
);
CREATE TABLE IF NOT EXISTS turns (
  id uuid PRIMARY KEY,
  conversation uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS turns_by_conversation ON turns(conversation, created_at);
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE records ENABLE ROW LEVEL SECURITY;
ALTER TABLE statement_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE turns ENABLE ROW LEVEL SECURITY;
