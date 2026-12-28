-- The processor time of each job of the collector: the 99th percentile of its runs over 24 hours.
CREATE TABLE processor_time (
  job TEXT PRIMARY KEY,
  runs INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  measured_at TEXT NOT NULL
) STRICT;

-- The alarms get a kind for a job above its budget.
CREATE TABLE new_alarms (
  kind TEXT NOT NULL CHECK (
    kind IN ('overdue job', 'slow job', 'missing source', 'stale source', 'missing component')
  ),
  subject TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  cleared_at TEXT,
  digest TEXT REFERENCES digests (day),
  PRIMARY KEY (kind, subject, raised_at)
) STRICT;
INSERT INTO new_alarms SELECT kind, subject, raised_at, cleared_at, digest FROM alarms;
DROP TABLE alarms;
ALTER TABLE new_alarms RENAME TO alarms;
CREATE UNIQUE INDEX one_open_alarm ON alarms (kind, subject) WHERE cleared_at IS NULL;
