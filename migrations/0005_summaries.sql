-- The last summary of each subject. text is empty when the check turned it down, and objection says why.
CREATE TABLE summaries (
  subject TEXT PRIMARY KEY,
  posture TEXT NOT NULL,
  text TEXT,
  objection TEXT,
  written_at TEXT NOT NULL
) STRICT;

CREATE TABLE neurons (
  day TEXT PRIMARY KEY,
  used INTEGER NOT NULL
) STRICT;
