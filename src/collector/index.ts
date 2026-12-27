import { SEED_CATALOG } from "../seed-catalog.ts";
import { saveDays } from "./days.ts";
import { sendDigests } from "./digest.ts";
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
  ALARM_RECIPIENT: string;
  /** The address of an outside check that raises its own alarm when the pings stop. */
  PING_URL: string;
}

export default {
  async scheduled({ cron, scheduledTime }, env) {
    const now = () => new Date();
    const send = (url: string, init?: RequestInit) => fetch(url, init);
    if (cron === POLL_CRON) {
      await poll({ db: env.DB, snapshots: env.SNAPSHOTS }, SEED_CATALOG, new Date(scheduledTime), {
        fetch: send,
        now,
      });
      return;
    }
    if (cron === PROBE_CRON) {
      await probeAll(env.DB, SEED_CATALOG, new Date(scheduledTime), { fetch: send, now });
      return;
    }
    if (cron === SUMMARY_CRON) {
      await summarize(env.DB, env.AI, SEED_CATALOG, now());
      return;
    }
    if (cron === DAILY_CRON) {
      await saveDays(env.DB, now());
      await expireRows(env.DB, now());
      await expireSnapshots(env.SNAPSHOTS, now());
      return;
    }
    if (cron !== WATCHDOG_CRON) throw new Error(`No job runs on ${cron}.`);
    const running = await watch(env.DB, SEED_CATALOG, now());
    const mail = { fetch: send, apiKey: env.RESEND_API_KEY, recipient: env.ALARM_RECIPIENT };
    const jobs = [sendDigests(env.DB, mail, now()), ...(running ? [ping(env.PING_URL)] : [])];
    // Both jobs run to the end before a failure of either one fails the run.
    const results = await Promise.allSettled(jobs);
    for (const result of results) if (result.status === "rejected") throw result.reason;
  },
} satisfies ExportedHandler<Env>;

async function ping(url: string): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The outside check answered HTTP ${String(response.status)}.`);
}
