import { WorkerEntrypoint } from "cloudflare:workers";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { readBills, type BillSecrets } from "./bills.ts";
import { sendDigest } from "./digest.ts";
import { publishEngineering } from "./engineering.ts";
import { countRequests } from "./fee.ts";
import type { GatherOptions } from "./gather.ts";
import { finishJob, type Job } from "./jobs.ts";
import { sendLogReports, writeLogReport } from "./log-report.ts";
import { scanLogs, type Workers } from "./log-scan.ts";
import { poll } from "./poll.ts";
import { measureJobs } from "./processor-time.ts";
import {
  BILLS_CRON,
  DAILY_CRON,
  LOG_SCAN_CRON,
  POLL_CRON,
  PROBE_CRON,
  PROCESSOR_TIME_CRON,
  REAL_REQUEST_CRON,
  WATCHDOG_CRON,
} from "./schedule.ts";
import { probeAll } from "./probe.ts";
import { publish } from "./publish.ts";
import { sendRealRequests, type ModelSecrets } from "./real-requests.ts";
import { expireRows } from "./retention.ts";
import { expireSnapshots } from "./snapshots.ts";
import { publishSpending } from "./spending-figures.ts";
import { sendTestAlarm } from "./test-alarm.ts";
import { watch } from "./watchdog.ts";

export interface Env extends BillSecrets, ModelSecrets {
  DB: D1Database;
  SNAPSHOTS: R2Bucket;
  /** Holds the entries that the public site reads. */
  PAGES: KVNamespace;
  /** Reads the logs of the account's Workers, and how many requests they got. */
  SQL: AnalyticsSQLBinding;
  WORKERS: Workers;
  RESEND_API_KEY: string;
  /** Who gets the alarm digest. */
  CONTACT_TO: string;
  /** The address of an outside check that raises its own alarm when the pings stop. */
  PING_URL: string;
}

type Run = (env: Env, scheduledAt: Date, options: GatherOptions) => Promise<void>;

/** Brings the pages up to date after the run. */
const published =
  (run: Run): Run =>
  async (env, scheduledAt, options) => {
    await run(env, scheduledAt, options);
    await publish(env.DB, env.PAGES, SEED_CATALOG, options.now());
    await publishEngineering(env.DB, env.PAGES, SEED_CATALOG, options.now());
    await publishSpending(env.DB, env.PAGES, options.now());
  };

const JOB_OF_CRON: Readonly<Record<string, readonly [Job, Run]>> = {
  [POLL_CRON]: [
    "poll",
    published(({ DB: db, SNAPSHOTS: snapshots }, scheduledAt, options) =>
      poll({ db, snapshots }, SEED_CATALOG, scheduledAt, options),
    ),
  ],
  [PROBE_CRON]: [
    "probes",
    published(({ DB }, scheduledAt, options) => probeAll(DB, SEED_CATALOG, scheduledAt, options)),
  ],
  [BILLS_CRON]: [
    "spending",
    published(async (env, _, options) => {
      await readBills(env.DB, env, options);
      try {
        await countRequests(env.DB, env.SQL, env.WORKERS, options.now());
      } catch (error) {
        console.error("The account's requests can't be counted.", error);
      }
    }),
  ],
  [REAL_REQUEST_CRON]: [
    "real-requests",
    published((env, scheduledAt, options) => sendRealRequests(env.DB, env, scheduledAt, options)),
  ],
  [PROCESSOR_TIME_CRON]: [
    "processor-time",
    ({ DB, SQL, WORKERS }, scheduledAt) =>
      measureJobs(DB, SQL, WORKERS.collector, nameOf, scheduledAt),
  ],
  [DAILY_CRON]: [
    "clean-up",
    async ({ DB, SNAPSHOTS }, _, { now }) => {
      await expireRows(DB, now());
      await expireSnapshots(SNAPSHOTS, now());
    },
  ],
  [LOG_SCAN_CRON]: [
    "log-scan",
    async ({ DB, SQL, WORKERS }, scheduledAt) => {
      await scanLogs(DB, SQL, WORKERS, scheduledAt);
      await writeLogReport(DB, scheduledAt);
    },
  ],
};

const nameOf = (cron: string): string | undefined =>
  cron === WATCHDOG_CRON ? "watchdog" : JOB_OF_CRON[cron]?.[0];

const options: GatherOptions = {
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
};

/** What the operations console calls, over a service binding. */
export class Alarms extends WorkerEntrypoint<Env> {
  async sendTestAlarm(): Promise<void> {
    const { DB, RESEND_API_KEY: apiKey, CONTACT_TO: recipient } = this.env;
    await sendTestAlarm(DB, { fetch: options.fetch, apiKey, recipient }, options.now());
  }
}

export default {
  async scheduled({ cron, scheduledTime }, env) {
    if (cron === WATCHDOG_CRON) {
      const { DB, RESEND_API_KEY: apiKey, CONTACT_TO: recipient } = env;
      try {
        await runWatchdog(env, options);
      } finally {
        await sendLogReports(DB, { fetch: options.fetch, apiKey, recipient });
      }
      return;
    }
    const [name, run] = JOB_OF_CRON[cron] ?? [];
    if (name === undefined || run === undefined) throw new Error(`No job runs on ${cron}.`);
    await run(env, new Date(scheduledTime), options);
    await finishJob(env.DB, name, options.now());
  },
} satisfies ExportedHandler<Env>;

/** The outside check gets its ping only while every job that the board needs runs on time and the digest goes out. */
async function runWatchdog(
  { DB, PAGES, RESEND_API_KEY: apiKey, CONTACT_TO: recipient, PING_URL }: Env,
  options: GatherOptions,
): Promise<void> {
  const { fetch, now } = options;
  const onTime = await watch(DB, SEED_CATALOG, now());
  try {
    await sendDigest(DB, { fetch, apiKey, recipient }, SEED_CATALOG, now());
    if (onTime) await ping(DB, PING_URL, options);
  } finally {
    await publishEngineering(DB, PAGES, SEED_CATALOG, now());
  }
}

async function ping(db: D1Database, url: string, { fetch, now }: GatherOptions): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The outside check answered HTTP ${String(response.status)}.`);
  await finishJob(db, "ping", now());
}
