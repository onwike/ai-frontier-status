# Missing source

The last poll that finished has no entry for a feed that the polls before it asked. The alarm clears once a poll has an entry for the feed again. You'll find the provider or platform in the alarm's email, and the feed's address in the operations console, under **Diagnostics**.

## What to check

1. The collector's logs in the Cloudflare dashboard, for an error while the poll saved its entries.
2. The entries of the last polls, in the D1 console: `SELECT scheduled_at, url, outcome FROM gathers ORDER BY scheduled_at DESC LIMIT 50`.
3. The last change to the feed's page in [the catalog](../../src/seed-catalog.ts).

## What to do

- If the last deploy changed how a poll gathers its feeds, find the last version that worked with `npx wrangler versions list --config wrangler.collector.jsonc --env=""` and deploy that one by its id with `npx wrangler rollback VERSION-ID --config wrangler.collector.jsonc --env=""`. Then fix the change on a branch with a test that shows it.
- If the error comes from D1, look at [Cloudflare's status page](https://www.cloudflarestatus.com) and wait until the platform recovers.
