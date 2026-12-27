-- What the board said about each product and platform at each poll. Rows go after 30 days.
CREATE TABLE states (
  scheduled_at TEXT NOT NULL REFERENCES polls (scheduled_at),
  reference TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('Operational', 'Degraded', 'Down', 'Unknown', 'Not listed')),
  PRIMARY KEY (scheduled_at, reference)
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
