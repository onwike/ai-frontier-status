-- When each scheduled job last finished a run, and since when the watchdog has been waiting for one.
CREATE TABLE jobs (
  name TEXT PRIMARY KEY,
  watched_from TEXT NOT NULL,
  finished_at TEXT
) STRICT;

CREATE TABLE digests (
  day TEXT PRIMARY KEY,
  closed_at TEXT NOT NULL,
  slot_taken INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT
) STRICT;

-- An alarm goes out with one digest. A digest that wasn't sent hands its alarms to the next one.
CREATE TABLE alarms (
  kind TEXT NOT NULL CHECK (kind IN ('overdue job', 'missing source', 'stale source', 'missing component')),
  subject TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  cleared_at TEXT,
  digest TEXT REFERENCES digests (day),
  PRIMARY KEY (kind, subject, raised_at)
) STRICT;

CREATE UNIQUE INDEX one_open_alarm ON alarms (kind, subject) WHERE cleared_at IS NULL;

-- Every Worker that sends email takes its slot here. Days are UTC, like the mail service's quota.
CREATE TABLE sends (
  day TEXT NOT NULL,
  class TEXT NOT NULL CHECK (class IN ('alarm', 'catalog', 'log scan', 'held contact', 'contact')),
  count INTEGER NOT NULL,
  PRIMARY KEY (day, class)
) STRICT;
