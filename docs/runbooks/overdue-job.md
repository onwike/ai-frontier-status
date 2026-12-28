# Overdue job

A scheduled job has gone longer without finishing a run than [its limit](../../src/collector/jobs.ts) allows. You'll find the job in the alarm's email. The alarm clears with the next run that finishes.

## What to check

1. The collector's logs in the Cloudflare dashboard: the last run of that job, and the error it ended with.
2. The collector's cron triggers in the dashboard, against `triggers` in [wrangler.collector.jsonc](../../wrangler.collector.jsonc).
3. [Cloudflare's status page](https://www.cloudflarestatus.com), for trouble with Workers, D1, KV, R2 or Workers AI.

## What to do

- If every run has ended with the same error since the last deploy, find the last version that worked with `npx wrangler versions list --config wrangler.collector.jsonc --env=""` and deploy that one by its id with `npx wrangler rollback VERSION-ID --config wrangler.collector.jsonc --env=""`. Then fix the error on a branch with a test that shows it.
- If a trigger is missing, deploy the collector again.
- If Cloudflare reports trouble, wait until the platform recovers.
