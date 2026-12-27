-- status is empty when no answer came. headers holds the two that the probe's class depends on.
CREATE TABLE probes (
  scheduled_at TEXT NOT NULL,
  reference TEXT NOT NULL,
  status INTEGER,
  headers TEXT NOT NULL,
  answered_ms INTEGER,
  PRIMARY KEY (scheduled_at, reference)
) STRICT, WITHOUT ROWID;
