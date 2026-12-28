# Stale source

The last good reading of a feed is older than the board allows, so whatever rests on that feed alone shows Unknown. The alarm clears with the next good reading. You'll find the provider or platform in the alarm's email, and the feed's address in the operations console, under **Diagnostics**. A feed that holds what a status page wrote about its incidents raises the same alarm after a day.

## What to check

1. What the last attempts met, in the D1 console: `SELECT scheduled_at, outcome, detail FROM gathers WHERE url = 'https://…' ORDER BY scheduled_at DESC LIMIT 12` for a feed of states, `SELECT * FROM histories` for a feed of incidents.
2. The feed's address in a browser, and the status page it belongs to.

## What to do

- `timeout`, `unreachable`, or `refused` with a server error: wait until the status page answers again.
- `refused` with HTTP 404 or 410: look for the feed's new address on the status page and change it in [the catalog](../../src/seed-catalog.ts).
- `malformed`: the feed has a new shape. Save a response as a fixture in `tests/fixtures/feeds`, write a test that reads it, and bring [the feed's reader](../../src/domain/feeds) up to date.
