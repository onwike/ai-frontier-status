-- What the status pages wrote about their incidents. notice is JSON with the title and the updates.
CREATE TABLE notices (
  page TEXT NOT NULL,
  id TEXT NOT NULL,
  ended_at TEXT,
  notice TEXT NOT NULL,
  PRIMARY KEY (page, id)
) STRICT, WITHOUT ROWID;

-- When the notices of each status page were last read. problem says what went wrong since then.
CREATE TABLE histories (
  page TEXT PRIMARY KEY,
  watched_from TEXT NOT NULL,
  read_at TEXT,
  problem TEXT
) STRICT;
