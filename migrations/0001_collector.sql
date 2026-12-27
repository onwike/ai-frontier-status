-- Every time is UTC text in the form 2026-12-27T07:00:00.000Z, so the order of the text is the order in time.

CREATE TABLE polls (
  scheduled_at TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT
) STRICT;

CREATE TABLE gathers (
  scheduled_at TEXT NOT NULL REFERENCES polls (scheduled_at),
  url TEXT NOT NULL,
  gathered_at TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('read', 'timeout', 'unreachable', 'refused', 'malformed')),
  detail TEXT,
  PRIMARY KEY (scheduled_at, url)
) STRICT;

-- The last good reading of each feed.
CREATE TABLE readings (
  url TEXT PRIMARY KEY,
  read_at TEXT NOT NULL,
  states TEXT NOT NULL,
  unnamed TEXT NOT NULL CHECK (unnamed IN ('Operational', 'Not listed'))
) STRICT;

CREATE TABLE incidents (
  reference TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  worst TEXT NOT NULL CHECK (worst IN ('Degraded', 'Down')),
  closed_at TEXT,
  PRIMARY KEY (reference, opened_at)
) STRICT;

CREATE UNIQUE INDEX one_open_incident ON incidents (reference) WHERE closed_at IS NULL;
