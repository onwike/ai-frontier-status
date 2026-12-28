-- Everything that its status page has left out, and when it was first back in normal operation after the last time. back_at is empty until then. Kept for good.
CREATE TABLE absences (
  reference TEXT PRIMARY KEY,
  back_at TEXT
) STRICT, WITHOUT ROWID;

INSERT INTO absences
SELECT reference, (
  SELECT min(scheduled_at) FROM states
  WHERE reference = away.reference AND scheduled_at > away.last_at AND state = 'Operational'
)
FROM (
  SELECT reference, max(scheduled_at) AS last_at FROM states WHERE state = 'Not listed' GROUP BY reference
) AS away;
