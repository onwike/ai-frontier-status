-- How long every source was under 15 minutes old since the poll before. It's empty for the first poll.
ALTER TABLE polls ADD COLUMN fresh_ms INTEGER;
