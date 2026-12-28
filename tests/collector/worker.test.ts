import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import budgets from "../../config/budgets.json" with { type: "json" };
import * as entry from "../../src/collector/index.ts";
import {
  BILLS_CRON,
  DAILY_CRON,
  LOG_SCAN_CRON,
  POLL_CRON,
  PROBE_CRON,
  PROCESSOR_TIME_CRON,
  REAL_REQUEST_CRON,
  SUMMARY_CRON,
  WATCHDOG_CRON,
} from "../../src/collector/schedule.ts";
import { feedsOf } from "../../src/collector/gather.ts";
import { historiesOf } from "../../src/collector/notices.ts";
import type { PageData } from "../../src/pages/data.ts";
import type { EngineeringData } from "../../src/pages/engineering-data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import site from "../../src/site/index.ts";
import adminConfig from "../../wrangler.admin.jsonc?raw";
import config from "../../wrangler.collector.jsonc?raw";
import { savedAnswer } from "./answers.ts";
import { DB, PAGES, rows, setting, SNAPSHOTS } from "./database.ts";
import { entry as logged, logsWith, WORKERS } from "./logs.ts";

const PING_URL = "https://ping.example.com/check";
const MAIL_URL = "https://api.resend.com/emails";
const env = {
  DB,
  SNAPSHOTS,
  PAGES,
  AI: { run: () => Promise.reject(new Error("No model answers in tests.")) },
  SQL: logsWith().logs,
  WORKERS,
  RESEND_API_KEY: "test-key",
  CONTACT_TO: "owner@example.com",
  PING_URL,
};
const keyed = { ...env, OPENAI_ADMIN_KEY: "openai-key", OPENAI_PROJECT_ID: "proj_1" };
/** 8 in the morning in New York. */
const NOW = new Date("2026-12-27T13:00:00.000Z");
const asked: string[] = [];
/** The options of each request. */
const options: RequestInit[] = [];
let refused: string | null = null;

beforeEach(() => {
  asked.length = 0;
  options.length = 0;
  refused = null;
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    asked.push(url);
    options.push(init);
    const answer = savedAnswer(url) ?? "{}";
    return Promise.resolve(new Response(answer, { status: url === refused ? 500 : 200 }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const run = (cron: string, scheduledTime = NOW, bindings: entry.Env = env) =>
  entry.default.scheduled(createScheduledController({ cron, scheduledTime }), bindings);
const finished = () => rows("SELECT name FROM jobs WHERE finished_at IS NOT NULL");
const daysBefore = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

test("the entry file exports the handler and what the console calls", async () => {
  expect(Object.keys(entry).toSorted()).toEqual(["Alarms", "default"]);
  expect(adminConfig.match(/"entrypoint": "\w+"/g)).toEqual(
    Array.from({ length: 2 }, () => '"entrypoint": "Alarms"'),
  );
  await new entry.Alarms(createExecutionContext(), env).sendTestAlarm();
  expect(asked).toEqual([MAIL_URL]);
});

test("the configuration schedules every job, names the secrets and keeps the Worker off the web", () => {
  const [, crons] = /"crons": \[([^\]]+)\]/.exec(config) ?? [];
  expect(crons?.match(/[^\s",][^"]+/g)).toEqual([
    POLL_CRON,
    PROBE_CRON,
    WATCHDOG_CRON,
    SUMMARY_CRON,
    BILLS_CRON,
    REAL_REQUEST_CRON,
    PROCESSOR_TIME_CRON,
    DAILY_CRON,
    LOG_SCAN_CRON,
  ]);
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

test("the answers that a poll parses stay within their budget", async () => {
  await run(POLL_CRON);
  const answers = asked.map((url) => savedAnswer(url));
  expect(answers).not.toContain(null);
  const bytes = new TextEncoder().encode(answers.join("")).length;
  expect(bytes / 1024).toBeLessThanOrEqual(budgets.pollKilobytes);
});

test.each([
  ["a feed", POLL_CRON],
  ["a probe", PROBE_CRON],
  ["a request with a key", BILLS_CRON],
])("%s is asked past every cache", async (_, cron) => {
  await run(cron, NOW, keyed);
  expect(new Set(options.map(({ cache }) => cache))).toEqual(new Set(["no-store"]));
});

test("the pages show the time of the last poll", async () => {
  await PAGES.put("settings", JSON.stringify({ look: "chart" }));
  const reads: unknown[] = [];
  const pages = {
    get: (key: string, how: "json") => {
      reads.push(how);
      return PAGES.get(key, how);
    },
  } as unknown as KVNamespace;
  const files = { style: "/one.css", font: "/one.woff2", icon: "/one.svg", script: "/one.js" };
  const built = {
    fetch: (address: string) => {
      const isList = address.endsWith("/assets.json");
      const answer = isList ? Response.json({ chart: files }) : new Response(null, { status: 404 });
      return Promise.resolve(answer);
    },
  } as unknown as Fetcher;
  const ORIGIN = "https://status.example.com";
  for (const minutes of [0, 5]) {
    const now = new Date(NOW.getTime() + minutes * 60_000);
    vi.setSystemTime(now);
    await run(POLL_CRON, now);
    for (const path of ["/", "/engineering"]) {
      const page = await site.fetch(
        new Request(`${ORIGIN}${path}`) as never,
        { ...env, PAGES: pages, ASSETS: built, ORIGIN, ROBOTS: "all" },
        createExecutionContext(),
      );
      expect(await page.text()).toContain(`data-polled="${now.toISOString()}"`);
    }
  }
  // A read with a cache time has its options in the place of this word.
  expect(new Set(reads)).toEqual(new Set(["json"]));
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

test("the summaries run on the states of the last poll", async () => {
  await run(POLL_CRON);
  await run(SUMMARY_CRON);
  expect(await finished()).toEqual([{ name: "poll" }, { name: "answers" }, { name: "summaries" }]);
});

test("a summary that gets no answer still lets the job finish", async () => {
  await run(POLL_CRON);
  await DB.prepare(
    "UPDATE readings SET states = replace(states, 'Operational', 'Down') WHERE url LIKE '%cohere%'",
  ).run();
  await run(SUMMARY_CRON);
  expect(await finished()).toEqual([{ name: "poll" }, { name: "summaries" }]);
});

test.each([POLL_CRON, PROBE_CRON, SUMMARY_CRON, BILLS_CRON, REAL_REQUEST_CRON])(
  "the job on %s ends with the pages",
  async (cron) => {
    await run(cron);
    expect(await PAGES.get("board", "json")).toMatchObject({
      polledAt: cron === POLL_CRON ? NOW.toISOString() : null,
    });
    expect(await PAGES.get("engineering", "json")).toMatchObject({
      reliability: { computedAt: NOW.toISOString() },
      runs: { parts: { poller: { succeededAt: cron === POLL_CRON ? NOW.toISOString() : null } } },
    });
    expect(await PAGES.get("spending", "json")).toMatchObject({ computedAt: NOW.toISOString() });
  },
);

test("the bills are read with the keys among the secrets", async () => {
  await run(BILLS_CRON);
  expect(asked).toEqual([]);
  expect(await finished()).toEqual([{ name: "spending" }]);
  await run(BILLS_CRON, NOW, keyed);
  expect(asked).toEqual([
    expect.stringMatching(/^https:\/\/api\.openai\.com\/v1\/organization\/costs/),
  ]);
});

test("a real request that gets no answer joins the page data and changes nothing else", async () => {
  await setting("real-requests", true);
  await setting("monthly-limit", 5);
  await run(POLL_CRON);
  const board = await PAGES.get<PageData>("board", "json");
  refused = "https://api.openai.com/v1/responses";
  await run(REAL_REQUEST_CRON, NOW, { ...env, OPENAI_API_KEY: "openai-key" });
  expect(asked).toContain(refused);
  expect(await rows("SELECT answered FROM real_requests")).toEqual([{ answered: 0 }]);
  const openai = { at: NOW.toISOString(), ms: null, asked: 1, answered: 0 };
  expect(await PAGES.get("board", "json")).toEqual({ ...board, requests: { openai } });
  expect(await finished()).toEqual([{ name: "poll" }, { name: "real-requests" }]);
});

test("a real request has 30 seconds to answer", async () => {
  await setting("real-requests", true);
  await setting("monthly-limit", 5);
  const timeout = vi.spyOn(AbortSignal, "timeout");
  await run(REAL_REQUEST_CRON, NOW, { ...env, OPENAI_API_KEY: "openai-key" });
  expect(timeout.mock.calls).toEqual([[30_000]]);
});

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

test("the log scan saves what the Workers logged under its scheduled time", async () => {
  const { asked, logs } = logsWith(logged());
  await run(LOG_SCAN_CRON, new Date("2026-12-27T11:14:00.000Z"), { ...env, SQL: logs });
  expect(asked[0]?.params).toMatchObject({
    to: "2026-12-27T11:00:00.000Z",
    collector: WORKERS.collector,
  });
  expect(await rows("SELECT message FROM findings")).toEqual([
    { message: "There is no page data yet." },
  ]);
  expect(await finished()).toEqual([{ name: "log-scan" }]);
});

test("the log scan of a day gets through although its first run fails", async () => {
  const [minutes = "", hour = ""] = LOG_SCAN_CRON.split(" ");
  const away = { query: () => Promise.reject(new Error("The logs are away.")) };
  const answers = [away as unknown as AnalyticsSQLBinding, logsWith(logged()).logs];
  for (const minute of minutes.split(",")) {
    const at = new Date(`2026-12-27T${hour}:${minute}:00.000Z`);
    await run(LOG_SCAN_CRON, at, { ...env, SQL: answers.shift() ?? env.SQL }).catch(() => null);
  }
  expect(await rows("SELECT count FROM findings")).toEqual([{ count: 3 }]);
  expect(await finished()).toEqual([{ name: "log-scan" }]);
});

test("the processor time of every schedule is saved under the name of its job", async () => {
  const names = {
    [POLL_CRON]: "poll",
    [PROBE_CRON]: "probes",
    [WATCHDOG_CRON]: "watchdog",
    [SUMMARY_CRON]: "summaries",
    [BILLS_CRON]: "spending",
    [REAL_REQUEST_CRON]: "real-requests",
    [PROCESSOR_TIME_CRON]: "processor-time",
    [DAILY_CRON]: "clean-up",
    [LOG_SCAN_CRON]: "log-scan",
  };
  const { asked, logs } = logsWith(
    ...Object.keys(names).map((cron, index) => ({ cron, runs: 24, ms: index })),
  );
  const at = new Date("2026-12-27T23:19:00.000Z");
  await run(PROCESSOR_TIME_CRON, at, { ...env, SQL: logs });
  expect(asked[0]?.params).toEqual({
    from: "2026-12-26T23:00:00.000Z",
    to: "2026-12-27T23:00:00.000Z",
    collector: WORKERS.collector,
  });
  expect(await rows("SELECT job FROM processor_time ORDER BY ms")).toEqual(
    Object.values(names).map((job) => ({ job })),
  );
  expect(await finished()).toEqual([{ name: "processor-time" }]);
});

test.each([LOG_SCAN_CRON, PROCESSOR_TIME_CRON])(
  "the job on %s isn't finished without the binding to the logs",
  async (cron) => {
    const unbound = { ...env, SQL: undefined as unknown as AnalyticsSQLBinding };
    await expect(run(cron, NOW, unbound)).rejects.toThrow(TypeError);
    expect(await finished()).toEqual([]);
  },
);

test("what the Workers logged reaches no page", async () => {
  await run(LOG_SCAN_CRON, NOW, { ...env, SQL: logsWith(logged()).logs });
  for (const cron of [POLL_CRON, PROBE_CRON, SUMMARY_CRON, BILLS_CRON]) await run(cron);
  const { keys } = await PAGES.list();
  expect(keys.map(({ name }) => name)).toEqual(["board", "engineering", "spending"]);
  for (const { name } of keys) expect(await PAGES.get(name)).not.toMatch(/no page data/i);
});

test("the watchdog pings the outside check until a job is overdue", async () => {
  await run(WATCHDOG_CRON);
  expect(asked).toEqual([PING_URL]);
  expect(await finished()).toEqual([{ name: "ping" }]);
  vi.setSystemTime(NOW.getTime() + 16 * 60_000);
  await run(WATCHDOG_CRON);
  expect(asked).toEqual([PING_URL]);
});

test("the watchdog shows an alarm among the records at once, also while no email goes out", async () => {
  vi.setSystemTime(NOW.getTime() - 16 * 60_000);
  await run(WATCHDOG_CRON);
  vi.setSystemTime(NOW);
  refused = MAIL_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The mail service answered HTTP 500.");
  const records = await PAGES.get<EngineeringData>("engineering", "json");
  expect(records?.reliability.alarms.map(({ subject }) => subject)).toEqual([
    "poll",
    "probes",
    "summaries",
  ]);
});

test("a ping or a digest that fails fails the run, and a failed digest holds the ping back", async () => {
  refused = PING_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The outside check answered HTTP 500.");
  expect(await finished()).toEqual([]);
  await DB.prepare("INSERT INTO alarms (kind, subject, raised_at) VALUES ('stale source', 'a', ?)")
    .bind(daysBefore(1))
    .run();
  asked.length = 0;
  refused = MAIL_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The mail service answered HTTP 500.");
  expect(asked).toEqual([MAIL_URL]);
});

test("the watchdog emails what the log scan found, and a failed send leaves the ping alone", async () => {
  await run(LOG_SCAN_CRON, NOW, { ...env, SQL: logsWith(logged()).logs });
  refused = MAIL_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The mail service answered HTTP 500.");
  expect(asked).toEqual([PING_URL, MAIL_URL]);
  expect(await finished()).toEqual([{ name: "log-scan" }, { name: "ping" }]);
  refused = null;
  vi.setSystemTime(NOW.getTime() + 16 * 60_000);
  await run(WATCHDOG_CRON);
  expect(asked).toEqual([PING_URL, MAIL_URL, MAIL_URL]);
});

test("the email with what the log scan found goes out although the ping fails", async () => {
  await run(LOG_SCAN_CRON, NOW, { ...env, SQL: logsWith(logged()).logs });
  refused = PING_URL;
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The outside check answered HTTP 500.");
  expect(asked).toEqual([PING_URL, MAIL_URL]);
  await expect(run(WATCHDOG_CRON)).rejects.toThrow("The outside check answered HTTP 500.");
  expect(asked).toEqual([PING_URL, MAIL_URL, PING_URL]);
});

test("a schedule without a job fails", async () => {
  await expect(run("0 0 * * *")).rejects.toThrow("No job runs on 0 0 * * *.");
});
