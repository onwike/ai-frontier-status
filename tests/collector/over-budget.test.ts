import { createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AT_ONCE } from "../../src/collector/gather.ts";
import worker, { type Env } from "../../src/collector/index.ts";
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
import { TOKEN_PRICES } from "../../src/domain/prices.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { savedAnswer } from "./answers.ts";
import { DB, PAGES, rows, setting, SNAPSHOTS } from "./database.ts";
import { entry, logsWith, WORKERS } from "./logs.ts";
import { MODEL_KEYS, MODEL_URLS, sampleAnswer } from "./model-apis.ts";

// Every test here runs the whole schedule.
vi.setConfig({ testTimeout: 20_000 });

const CENT = DOLLAR / 100;
const NOON = new Date("2026-12-27T12:00:00Z");
const EVERY_JOB = [
  POLL_CRON,
  PROBE_CRON,
  WATCHDOG_CRON,
  BILLS_CRON,
  SUMMARY_CRON,
  REAL_REQUEST_CRON,
  PROCESSOR_TIME_CRON,
  DAILY_CRON,
  LOG_SCAN_CRON,
];
const EVERY_PAID_CALL = new Set(["Workers AI", ...MODEL_URLS]);

/** The calls that cost money, in the order in which they went out. */
const paid: string[] = [];
/** What OpenAI's bill for December 1 says, or null while it can't be read. */
let billedCents: number | null;
/** What happens while a paid call runs. */
let meanwhile: () => Promise<unknown>;

const env: Env = {
  DB,
  SNAPSHOTS,
  PAGES,
  AI: {
    run: async () => {
      paid.push("Workers AI");
      await meanwhile();
      return {};
    },
  },
  SQL: logsWith(entry({ cron: POLL_CRON, runs: 288, ms: 325 })).logs,
  WORKERS,
  RESEND_API_KEY: "test-key",
  CONTACT_TO: "owner@example.com",
  PING_URL: "https://ping.example.com/check",
  ...MODEL_KEYS,
  OPENAI_ADMIN_KEY: "openai-admin-key",
  OPENAI_PROJECT_ID: "proj_1",
};

const bill = (cents: number) =>
  JSON.stringify({
    has_more: false,
    data: [
      {
        start_time: Date.UTC(2026, 11, 1) / 1_000,
        results: [{ amount: { value: cents / 100, currency: "usd" } }],
      },
    ],
  });

async function answer(url: string, { method }: RequestInit): Promise<Response> {
  // The probes ask some of the same addresses, without a key and for free.
  if (method === "POST" && MODEL_URLS.includes(url)) {
    paid.push(url);
    await meanwhile();
    return new Response(sampleAnswer(url));
  }
  if (url.startsWith("https://api.openai.com/v1/organization/costs")) {
    return billedCents === null
      ? new Response(null, { status: 503 })
      : new Response(bill(billedCents));
  }
  const saved = savedAnswer(url) ?? "{}";
  // An outage at OpenAI gives the summaries something to say.
  const isOpenAi = url === "https://status.openai.com/api/v2/components.json";
  return new Response(isOpenAi ? saved.replaceAll('"operational"', '"major_outage"') : saved);
}

beforeEach(() => {
  paid.length = 0;
  billedCents = 0;
  meanwhile = () => Promise.resolve();
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  vi.stubGlobal("fetch", answer);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const run = (cron: string, scheduledTime = new Date()) =>
  worker.scheduled(createScheduledController({ cron, scheduledTime }), env);

/** Runs every job on the schedule, and each one twice at the same time. */
async function runEveryJob(at: Date): Promise<void> {
  vi.setSystemTime(at);
  for (const cron of EVERY_JOB) await Promise.all([run(cron), run(cron)]);
}

/** Puts an amount on the bill and reads it, or lets the bill fail. */
async function readBill(cents: number | null): Promise<void> {
  billedCents = cents;
  await run(BILLS_CRON);
}

/** Notes what the board's own calls cost on a day. */
const spend = (day: string, cents: number) =>
  DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES (?, 'openai', ?, 0)")
    .bind(day, cents * CENT)
    .run();
const costs = () => rows("SELECT * FROM costs ORDER BY day, source");
/** What the month has cost, as the pages show it. */
const shown = async () =>
  (await PAGES.get<{ spentDollars: number | null }>("spending", "json"))?.spentDollars;

test.each([
  {},
  { "real-requests": true },
  { "monthly-limit": 5 },
  { "monthly-limit": 5, "real-requests": false },
  { "monthly-limit": 5, "real-requests": "on" },
])("no real request goes out on a deployment with the settings %j", async (settings) => {
  for (const [name, value] of Object.entries(settings)) await setting(name, value);
  await runEveryJob(NOON);
  expect(new Set(paid)).toEqual(new Set(["Workers AI"]));
});

describe("With a limit of 5 dollars", () => {
  beforeEach(async () => {
    await setting("real-requests", true);
    await setting("monthly-limit", 5);
    await run(POLL_CRON);
    await readBill(0);
  });

  test("every paid call goes out while there is room, and each real request once", async () => {
    await runEveryJob(NOON);
    expect(new Set(paid)).toEqual(EVERY_PAID_CALL);
    expect(paid.filter((call) => call !== "Workers AI").toSorted()).toEqual(MODEL_URLS.toSorted());
  });

  const tomorrow = new Date("2026-12-28T12:00:01Z");
  const dropBill = () => DB.prepare("DELETE FROM bills").run();
  test.each<[string, number | null, () => Promise<unknown>, Date?]>([
    ["calls have left less than any call can cost", 5, () => spend("2026-12-03", 499.995)],
    ["a bill has reached it", 5, () => readBill(500)],
    [
      "a bill and calls have reached it together",
      5,
      () => Promise.all([readBill(300), spend("2026-12-03", 199.995)]),
    ],
    ["it is down to nothing", 0, () => setting("monthly-limit", 0)],
    ["it isn't an amount", 0, () => setting("monthly-limit", "5")],
    ["nobody could read a bill for a day", null, () => readBill(null), tomorrow],
    ["nobody could ever read a bill", null, () => dropBill().then(() => readBill(null))],
  ])("no paid call goes out once %s", async (_, spent, arrange, at = NOON) => {
    await arrange();
    const before = await costs();
    await runEveryJob(at);
    expect(paid).toEqual([]);
    expect(await costs()).toEqual(before);
    expect(await shown()).toBe(spent);
  });

  test("the room for one more call goes to one call, however many runs overlap", async () => {
    await spend("2026-12-03", 499.99);
    const nextHour = new Date(NOON.getTime() + 3_600_000);
    await Promise.all([
      run(SUMMARY_CRON),
      run(REAL_REQUEST_CRON),
      run(REAL_REQUEST_CRON, nextHour),
      run(SUMMARY_CRON),
    ]);
    expect(paid).toEqual(["https://api.cohere.com/v2/chat"]);
  });

  test("a switch that goes off during a run holds back every call that is still to come", async () => {
    meanwhile = () => setting("summaries", false);
    await run(SUMMARY_CRON);
    expect(paid).toEqual(["Workers AI"]);
    paid.length = 0;
    meanwhile = () => setting("real-requests", false);
    await run(REAL_REQUEST_CRON);
    expect(paid.length).toBeGreaterThan(0);
    expect(MODEL_URLS.slice(AT_ONCE).filter((url) => paid.includes(url))).toEqual([]);
  });

  test("the limit holds over midnight, and a new month (UTC) starts from nothing", async () => {
    await spend("2026-12-03", 499.995);
    for (const time of ["30T23:59:59.999Z", "31T00:00:00Z", "31T23:59:59.999Z"]) {
      await runEveryJob(new Date(`2026-12-${time}`));
      expect(paid).toEqual([]);
    }
    await runEveryJob(new Date("2027-01-01T00:00:00Z"));
    expect(new Set(paid)).toEqual(EVERY_PAID_CALL);
  });

  test("a model without a price gets no request", async () => {
    const price = TOKEN_PRICES["gpt-6-luna"];
    Reflect.deleteProperty(TOKEN_PRICES, "gpt-6-luna");
    try {
      await runEveryJob(NOON);
    } finally {
      Object.assign(TOKEN_PRICES, { "gpt-6-luna": price });
    }
    expect(MODEL_URLS.filter((url) => !paid.includes(url))).toEqual([
      "https://api.openai.com/v1/responses",
    ]);
  });
});
