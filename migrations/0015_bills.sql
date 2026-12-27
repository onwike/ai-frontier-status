-- How far the amounts of each bill reach. problem says what went wrong since the last good reading.
CREATE TABLE bills (
  source TEXT PRIMARY KEY,
  watched_from TEXT NOT NULL,
  as_of TEXT,
  problem TEXT
) STRICT;

-- What a bill names for each day (UTC), in billionths of a dollar, and what the board had counted for
-- that day by then.
CREATE TABLE bill_days (
  source TEXT NOT NULL,
  day TEXT NOT NULL,
  nanos INTEGER NOT NULL,
  counted INTEGER NOT NULL,
  PRIMARY KEY (source, day)
) STRICT, WITHOUT ROWID;

-- What each day cost. A day on a bill counts as billed. What the board has counted beyond the bill is an
-- estimate, and it counts too until the bill reaches a full day past the day's end.
CREATE VIEW spending (source, day, nanos, billed) AS
SELECT source, day, nanos, 1 FROM bill_days
UNION ALL
SELECT costs.source, costs.day,
  max(costs.nanos - coalesce(min(bill_days.nanos, bill_days.counted), 0), 0), 0
FROM costs
LEFT JOIN bill_days ON bill_days.source = costs.source AND bill_days.day = costs.day
LEFT JOIN bills ON bills.source = costs.source
WHERE bill_days.day IS NULL OR coalesce(bills.as_of, '') < date(costs.day, '+2 days');
