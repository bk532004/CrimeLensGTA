-- Schema only; no data or credentials are included.
CREATE TABLE IF NOT EXISTS ai_requests (
  request_id TEXT PRIMARY KEY,
  created_utc TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('pending','ready','clarification','unsupported','error')),
  http_status INTEGER,
  upstream_status INTEGER,
  elapsed_ms INTEGER,
  input_tokens INTEGER,
  output_tokens INTEGER,
  mode TEXT,
  offence_codes TEXT,
  police_services TEXT,
  start_year INTEGER,
  end_year INTEGER,
  clarification_code TEXT,
  question_text TEXT
);
CREATE INDEX IF NOT EXISTS ai_requests_created ON ai_requests(created_utc);
