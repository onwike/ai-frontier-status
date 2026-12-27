-- What the board said about each provider, product and platform at each poll. Rows go after 30 days.
CREATE TABLE states (
  reference TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('Operational', 'Degraded', 'Down', 'Unknown', 'Not listed')),
  PRIMARY KEY (reference, scheduled_at)
) STRICT, WITHOUT ROWID;

-- One row for each day (UTC), kept for good.
CREATE TABLE days (
  day TEXT NOT NULL,
  reference TEXT NOT NULL,
  normal_ms INTEGER NOT NULL,
  known_ms INTEGER NOT NULL,
  PRIMARY KEY (day, reference)
) STRICT, WITHOUT ROWID;

CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  changed_at TEXT NOT NULL
) STRICT;

ALTER TABLE incidents ADD COLUMN source TEXT NOT NULL DEFAULT 'board' CHECK (source IN ('board', 'import'));
