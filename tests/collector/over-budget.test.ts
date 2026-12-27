import { createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import worker, { type Env } from "../../src/collector/index.ts";
import {
  BILLS_CRON,
  DAILY_CRON,
  POLL_CRON,
  PROBE_CRON,
  REAL_REQUEST_CRON,
  SUMMARY_CRON,
  WATCHDOG_CRON,
} from "../../src/collector/schedule.ts";
import { TOKEN_PRICES } from "../../src/domain/prices.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import type { SpendingData } from "../../src/pages/spending-data.ts";
import { savedAnswer } from "./answers.ts";
import { DB, PAGES, rows, setting, SNAPSHOTS } from "./database.ts";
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
  DAILY_CRON,
];
const EVERY_PAID_CALL = new Set(["Workers AI", ...MODEL_URLS]);

/** The calls that cost money, in the order in which they went out. */
const paid: string[] = [];
/** What OpenAI's bill for December 1 says, or null while it can't be read. */
let billedCents: number | null;

const env: Env = {
  DB,
  SNAPSHOTS,
  PAGES,
  AI: {
    run: () => {
      paid.push("Workers AI");
      return Promise.resolve({});
    },
  },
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

function answer(url: string, { method }: RequestInit): Response {
  // The probes ask some of the same addresses, without a key and for free.
  if (method === "POST" && MODEL_URLS.includes(url)) {
    paid.push(url);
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
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => Promise.resolve(answer(url, init)));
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
const limitReached = async () => (await PAGES.get<SpendingData>("spending", "json"))?.limitReached;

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
    expect(await limitReached()).toBe(false);
  });

  const tomorrow = new Date("2026-12-28T12:00:01Z");
  const dropBill = () => DB.prepare("DELETE FROM bills").run();
  test.each<[string, boolean | null, () => Promise<unknown>, Date?]>([
    ["calls have reached it", true, () => spend("2026-12-03", 499.5)],
    ["a bill has reached it", true, () => readBill(500)],
    [
      "a bill and calls have reached it together",
      true,
      () => Promise.all([readBill(300), spend("2026-12-03", 199.5)]),
    ],
    ["it is down to nothing", true, () => setting("monthly-limit", 0)],
    ["it isn't an amount", true, () => setting("monthly-limit", "5")],
    ["nobody could read a bill for a day", null, () => readBill(null), tomorrow],
    ["nobody could ever read a bill", null, () => dropBill().then(() => readBill(null))],
  ])("no paid call goes out once %s", async (_, reached, arrange, at = NOON) => {
    await arrange();
    const before = await costs();
    await runEveryJob(at);
    expect(paid).toEqual([]);
    expect(await costs()).toEqual(before);
    expect(await limitReached()).toBe(reached);
  });

  test("one more call goes out for the last cent, however many runs overlap", async () => {
    await spend("2026-12-03", 499);
    const nextHour = new Date(NOON.getTime() + 3_600_000);
    await Promise.all([
      run(SUMMARY_CRON),
      run(REAL_REQUEST_CRON),
      run(REAL_REQUEST_CRON, nextHour),
      run(SUMMARY_CRON),
    ]);
    expect(paid).toHaveLength(1);
  });

  test("the limit holds over midnight, and a new month (UTC) starts from nothing", async () => {
    await spend("2026-12-03", 499.5);
    for (const time of ["30T23:59:59.999Z", "31T00:00:00Z", "31T23:59:59.999Z"]) {
      await runEveryJob(new Date(`2026-12-${time}`));
      expect(paid).toEqual([]);
      expect(await limitReached()).toBe(true);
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
