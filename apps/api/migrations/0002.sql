CREATE TABLE IF NOT EXISTS ai_usage (
  scope text NOT NULL,
  bucket timestamptz NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, bucket)
);
CREATE INDEX IF NOT EXISTS ai_usage_bucket ON ai_usage(bucket);
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
