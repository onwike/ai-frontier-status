-- What the board's own paid calls cost on each day (UTC), in billionths of a dollar, and the tokens they took.
-- While a call runs, the most that it can cost stands here.
CREATE TABLE costs (
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  nanos INTEGER NOT NULL,
  tokens INTEGER NOT NULL,
  PRIMARY KEY (day, source)
) STRICT, WITHOUT ROWID;
