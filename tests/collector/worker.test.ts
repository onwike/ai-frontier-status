import { createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as entry from "../../src/collector/index.ts";
import {
  DAILY_CRON,
  POLL_CRON,
  PROBE_CRON,
  SUMMARY_CRON,
  WATCHDOG_CRON,
} from "../../src/collector/schedule.ts";
import { feedsOf } from "../../src/collector/gather.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import config from "../../wrangler.collector.jsonc?raw";
import { DB, rows, SNAPSHOTS } from "./database.ts";

const PING_URL = "https://ping.example.com/check";
const env = {
  DB,
  SNAPSHOTS,
  AI: { run: () => Promise.reject(new Error("No model answers in tests.")) },
  RESEND_API_KEY: "test-key",
  ALARM_RECIPIENT: "owner@example.com",
  PING_URL,
};
const asked: string[] = [];
let status = 200;

beforeEach(() => {
  asked.length = 0;
  status = 200;
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return Promise.resolve(new Response("{}", { status }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const run = (cron: string, scheduledTime = new Date()) =>
  entry.default.scheduled(createScheduledController({ cron, scheduledTime }), env);

test("the entry file exports the handler alone, because the runtime refuses anything else", () => {
  expect(Object.keys(entry)).toEqual(["default"]);
});

test("the configuration schedules both jobs and keeps the Worker off the web", () => {
  expect(config).toContain(
    `"crons": ["${POLL_CRON}", "${PROBE_CRON}", "${WATCHDOG_CRON}", "${SUMMARY_CRON}", "${DAILY_CRON}"]`,
  );
  expect(config).toContain('"workers_dev": false');
  expect(config).toContain('"preview_urls": false');
});

test("the poll reads every feed under its scheduled time", async () => {
  const scheduledTime = new Date();
  await run(POLL_CRON, scheduledTime);
  expect(asked.toSorted()).toEqual(
    feedsOf(SEED_CATALOG)
      .map(({ url }) => url)
      .toSorted(),
  );
  expect(await rows("SELECT scheduled_at FROM polls")).toEqual([
    { scheduled_at: scheduledTime.toISOString() },
  ]);
});

test("the watchdog pings the outside check while the poll runs, and goes silent once it's frozen", async () => {
  await run(WATCHDOG_CRON);
  expect(asked).not.toContain(PING_URL);
  await run(POLL_CRON);
  await run(WATCHDOG_CRON);
  expect(asked).toContain(PING_URL);
});

test("a ping that fails fails the run", async () => {
  await run(POLL_CRON);
  status = 500;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("HTTP 500");
});

test("a schedule without a job fails", async () => {
  await expect(run("0 0 * * *")).rejects.toThrow("No job runs on 0 0 * * *.");
});
