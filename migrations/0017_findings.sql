-- What the board's Workers logged as a warning or an error. Entries that differ in numbers, times and
-- ids alone share a row with one pattern. A row goes out with one report, an email named by its day.
CREATE TABLE findings (
  id INTEGER PRIMARY KEY,
  worker TEXT NOT NULL,
  level TEXT NOT NULL,
  pattern TEXT NOT NULL,
  message TEXT NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  count INTEGER NOT NULL,
  report TEXT,
  UNIQUE (worker, level, pattern)
) STRICT;

-- A report stays here until the mail service has taken it.
CREATE TABLE log_reports (
  day TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  text TEXT NOT NULL
) STRICT;
