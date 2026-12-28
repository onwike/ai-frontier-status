# Slow job

A job of the collector needs more processor time than [the budget](../../src/domain/reliability.ts) allows. You'll find the job in the alarm's email. The collector measures its jobs once an hour and takes the 99th percentile of the last 24 hours, so the alarm can stay open for up to a day after the job is fast again.

## What to check

1. The last measurement, in the D1 console: `SELECT job, runs, ms, measured_at FROM processor_time ORDER BY ms DESC`.
2. The job's runs in the collector's logs in the Cloudflare dashboard, for the hour in which they began to need more time.
3. The deploys of the collector before that hour, and what they changed in the job.

## What to do

- If the job has been slower since a deploy, find the last version before it with `npx wrangler versions list --config wrangler.collector.jsonc --env=""` and deploy that one by its id with `npx wrangler rollback VERSION-ID --config wrangler.collector.jsonc --env=""`. Then fix the change on a branch with a test that shows it.
- If the poll is slower because a status page's feed has grown, bring [the feed's reader](../../src/domain/feeds) to read only what the board needs.
- If the job has more to do because the catalog has grown, set the budget anew.
