import { SEED_CATALOG } from "../seed-catalog.ts";
import { saveDays } from "./days.ts";
import { sendDigest } from "./digest.ts";
import type { GatherOptions } from "./gather.ts";
import { finishJob, type Job } from "./jobs.ts";
import { poll } from "./poll.ts";
import { DAILY_CRON, POLL_CRON, PROBE_CRON, SUMMARY_CRON, WATCHDOG_CRON } from "./schedule.ts";
import { probeAll } from "./probe.ts";
import { expireRows } from "./retention.ts";
import { expireSnapshots } from "./snapshots.ts";
import { summarize, type Models } from "./summarize.ts";
import { watch } from "./watchdog.ts";

export interface Env {
  DB: D1Database;
  SNAPSHOTS: R2Bucket;
  AI: Models;
  RESEND_API_KEY: string;
  /** Who gets the alarm digest. */
  CONTACT_TO: string;
  /** The address of an outside check that raises its own alarm when the pings stop. */
  PING_URL: string;
}

type Run = (env: Env, scheduledAt: Date, options: GatherOptions) => Promise<void>;

const JOB_OF_CRON: Readonly<Record<string, readonly [Job, Run]>> = {
  [POLL_CRON]: [
    "poll",
    ({ DB: db, SNAPSHOTS: snapshots }, scheduledAt, options) =>
      poll({ db, snapshots }, SEED_CATALOG, scheduledAt, options),
  ],
  [PROBE_CRON]: [
    "probes",
    ({ DB }, scheduledAt, options) => probeAll(DB, SEED_CATALOG, scheduledAt, options),
  ],
  [SUMMARY_CRON]: ["summaries", ({ DB, AI }, _, { now }) => summarize(DB, AI, SEED_CATALOG, now())],
  [DAILY_CRON]: [
    "daily figures",
    async ({ DB, SNAPSHOTS }, _, { now }) => {
      await saveDays(DB, now());
      await expireRows(DB, now());
      await expireSnapshots(SNAPSHOTS, now());
    },
  ],
};

export default {
  async scheduled({ cron, scheduledTime }, env) {
    const options = {
      fetch: (url: string, init: RequestInit) => fetch(url, init),
      now: () => new Date(),
    };
    if (cron === WATCHDOG_CRON) {
      await runWatchdog(env, options);
      return;
    }
    const [name, run] = JOB_OF_CRON[cron] ?? [];
    if (name === undefined || run === undefined) throw new Error(`No job runs on ${cron}.`);
    await run(env, new Date(scheduledTime), options);
    await finishJob(env.DB, name, options.now());
  },
} satisfies ExportedHandler<Env>;

/** The outside check gets its ping only while every job runs on time and the digest goes out. */
async function runWatchdog(
  { DB, RESEND_API_KEY: apiKey, CONTACT_TO: recipient, PING_URL }: Env,
  { fetch, now }: GatherOptions,
): Promise<void> {
  const onTime = await watch(DB, SEED_CATALOG, now());
  await sendDigest(DB, { fetch, apiKey, recipient }, now());
  if (!onTime) return;
  const response = await fetch(PING_URL, { signal: AbortSignal.timeout(10_000) });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The outside check answered HTTP ${String(response.status)}.`);
}
