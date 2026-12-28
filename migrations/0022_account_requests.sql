-- The requests of the last 30 days: those to the board, and those to every Worker but the contact Worker.
CREATE TABLE account_requests (
  board INTEGER NOT NULL,
  account INTEGER NOT NULL,
  counted_at TEXT NOT NULL
) STRICT;
