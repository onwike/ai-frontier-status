-- status is empty when no answer came. headers holds the two that the probe's class depends on.
CREATE TABLE probes (
  scheduled_at TEXT NOT NULL,
  reference TEXT NOT NULL,
  status INTEGER,
  headers TEXT NOT NULL,
  answered_ms INTEGER,
  PRIMARY KEY (scheduled_at, reference)
) STRICT, WITHOUT ROWID;

-- The probes of each day (UTC), and how many of them got a response. Kept for good.
CREATE TABLE probe_days (
  reference TEXT NOT NULL,
  day TEXT NOT NULL,
  asked INTEGER NOT NULL,
  answered INTEGER NOT NULL,
  PRIMARY KEY (reference, day)
) STRICT, WITHOUT ROWID;
