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
import { historiesOf } from "../../src/collector/notices.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import config from "../../wrangler.collector.jsonc?raw";
import { savedAnswer } from "./answers.ts";
import { DB, PAGES, rows, SNAPSHOTS } from "./database.ts";

const PING_URL = "https://ping.example.com/check";
const MAIL_URL = "https://api.resend.com/emails";
const env = {
  DB,
  SNAPSHOTS,
  PAGES,
  AI: { run: () => Promise.reject(new Error("No model answers in tests.")) },
  RESEND_API_KEY: "test-key",
  CONTACT_TO: "owner@example.com",
  PING_URL,
};
/** 8 in the morning in New York. */
const NOW = new Date("2026-12-27T13:00:00.000Z");
const asked: string[] = [];
let refused: string | null = null;

beforeEach(() => {
  asked.length = 0;
  refused = null;
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    const answer = savedAnswer(url) ?? "{}";
    return Promise.resolve(new Response(answer, { status: url === refused ? 500 : 200 }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const run = (cron: string, scheduledTime = NOW) =>
  entry.default.scheduled(createScheduledController({ cron, scheduledTime }), env);
const finished = () => rows("SELECT name FROM jobs WHERE finished_at IS NOT NULL");
const daysBefore = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

test("the entry file exports the handler alone", () => {
  expect(Object.keys(entry)).toEqual(["default"]);
});

test("the configuration schedules every job, names the secrets and keeps the Worker off the web", () => {
  expect(config).toContain(
    `"crons": ["${POLL_CRON}", "${PROBE_CRON}", "${WATCHDOG_CRON}", "${SUMMARY_CRON}", "${DAILY_CRON}"]`,
  );
  expect(config).toContain('"required": ["RESEND_API_KEY", "CONTACT_TO", "PING_URL"]');
  expect(config).toContain('"workers_dev": false');
  expect(config).toContain('"preview_urls": false');
});

test("the poll reads every feed under its scheduled time and saves a snapshot", async () => {
  await run(POLL_CRON);
  const addresses = (from: readonly { url: string }[]) => from.map(({ url }) => url);
  const feeds = addresses(feedsOf(SEED_CATALOG));
  expect(asked.slice(0, feeds.length).toSorted()).toEqual(feeds.toSorted());
  expect(asked.slice(feeds.length).toSorted()).toEqual(
    addresses(historiesOf(SEED_CATALOG)).toSorted(),
  );
  expect(await rows("SELECT count(*) AS unread FROM histories WHERE read_at IS NULL")).toEqual([
    { unread: 0 },
  ]);
  expect(await rows("SELECT scheduled_at FROM polls")).toEqual([
    { scheduled_at: NOW.toISOString() },
  ]);
  expect((await SNAPSHOTS.list()).objects).toHaveLength(1);
  expect(await finished()).toEqual([{ name: "poll" }]);
});

test("a poll whose snapshot fails isn't finished", async () => {
  const broken = { put: () => Promise.reject(new Error("The bucket is away.")) };
  const controller = createScheduledController({ cron: POLL_CRON, scheduledTime: NOW });
  const failing = { ...env, SNAPSHOTS: broken as unknown as R2Bucket };
  await expect(entry.default.scheduled(controller, failing)).rejects.toThrow("The bucket is away.");
  expect(await finished()).toEqual([]);
});

test("the probes ask every address in the catalog", async () => {
  await run(PROBE_CRON);
  const addresses = SEED_CATALOG.providers.flatMap(({ products }) =>
    products.flatMap(({ probe }) => probe ?? []),
  );
  expect(asked.toSorted()).toEqual(addresses.toSorted());
  expect(await rows("SELECT count(*) AS probes FROM probes")).toEqual([
    { probes: addresses.length },
  ]);
  expect(await finished()).toEqual([{ name: "probes" }]);
});

test("the summaries cover the board and each provider", async () => {
  await run(POLL_CRON);
  await run(SUMMARY_CRON);
  const subjects = await rows<{ subject: string }>("SELECT subject FROM summaries");
  expect(subjects.map(({ subject }) => subject).toSorted()).toEqual(
    ["board", ...SEED_CATALOG.providers.map(({ id }) => id)].toSorted(),
  );
  expect(await finished()).toEqual([{ name: "poll" }, { name: "summaries" }]);
});

test.each([POLL_CRON, PROBE_CRON, SUMMARY_CRON])(
  "the job on %s ends with the pages",
  async (cron) => {
    await run(cron);
    expect(await PAGES.get("board", "json")).toMatchObject({
      polledAt: cron === POLL_CRON ? NOW.toISOString() : null,
    });
  },
);

test("the clean-up clears out what is past its time", async () => {
  const state = DB.prepare("INSERT INTO states VALUES ('openai/api', ?, 'Operational')");
  await DB.batch([31, 1].map((days) => state.bind(daysBefore(days))));
  await SNAPSHOTS.put(`quiet/${daysBefore(31)}.json.gz`, "");
  await SNAPSHOTS.put(`quiet/${daysBefore(1)}.json.gz`, "");
  await run(DAILY_CRON);
  expect(await rows("SELECT scheduled_at FROM states")).toEqual([{ scheduled_at: daysBefore(1) }]);
  expect((await SNAPSHOTS.list()).objects.map(({ key }) => key)).toEqual([
    `quiet/${daysBefore(1)}.json.gz`,
  ]);
  expect(await finished()).toEqual([{ name: "clean-up" }]);
});

test("the watchdog pings the outside check until a job is overdue", async () => {
  await run(WATCHDOG_CRON);
  expect(asked).toEqual([PING_URL]);
  vi.setSystemTime(NOW.getTime() + 16 * 60_000);
  await run(WATCHDOG_CRON);
  expect(asked).toEqual([PING_URL]);
});

test("a ping or a digest that fails fails the run, and a failed digest holds the ping back", async () => {
  refused = PING_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The outside check answered HTTP 500.");
  await DB.prepare("INSERT INTO alarms (kind, subject, raised_at) VALUES ('stale source', 'a', ?)")
    .bind(daysBefore(1))
    .run();
  asked.length = 0;
  refused = MAIL_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The mail service answered HTTP 500.");
  expect(asked).toEqual([MAIL_URL]);
});

test("a schedule without a job fails", async () => {
  await expect(run("0 0 * * *")).rejects.toThrow("No job runs on 0 0 * * *.");
});
