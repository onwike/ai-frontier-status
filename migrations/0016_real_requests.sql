-- One real request to each provider an hour (UTC), on record before it goes out. answered says whether an
-- answer with text came back, and stays empty when nobody can tell. problem says why no text came.
CREATE TABLE real_requests (
  provider TEXT NOT NULL,
  hour TEXT NOT NULL,
  model TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  answered INTEGER,
  answered_ms INTEGER,
  tokens INTEGER,
  nanos INTEGER,
  problem TEXT,
  PRIMARY KEY (provider, hour)
) STRICT, WITHOUT ROWID;
