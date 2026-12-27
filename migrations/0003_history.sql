-- What the board said about each provider, product and platform at each poll. Rows go after 30 days.
CREATE TABLE states (
  reference TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('Operational', 'Degraded', 'Down', 'Unknown', 'Not listed')),
  PRIMARY KEY (reference, scheduled_at)
) STRICT, WITHOUT ROWID;

-- For each hour, the time with a reading, and how much of it was normal operation or an outage. Rows go after 30 days.
CREATE TABLE hours (
  reference TEXT NOT NULL,
  hour TEXT NOT NULL,
  normal_ms INTEGER NOT NULL,
  down_ms INTEGER NOT NULL,
  known_ms INTEGER NOT NULL,
  PRIMARY KEY (reference, hour)
) STRICT, WITHOUT ROWID;

-- The hours of each day (UTC) together, kept for good.
CREATE TABLE days (
  reference TEXT NOT NULL,
  day TEXT NOT NULL,
  normal_ms INTEGER NOT NULL,
  down_ms INTEGER NOT NULL,
  known_ms INTEGER NOT NULL,
  PRIMARY KEY (reference, day)
) STRICT, WITHOUT ROWID;

CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  changed_at TEXT NOT NULL
) STRICT;

ALTER TABLE incidents ADD COLUMN source TEXT NOT NULL DEFAULT 'board' CHECK (source IN ('board', 'import'));
