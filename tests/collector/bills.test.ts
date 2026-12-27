import { beforeEach, describe, expect, test } from "vitest";
import { readBills, type BillSecrets } from "../../src/collector/bills.ts";
import { setAside, settle } from "../../src/collector/spending.ts";
import { finishPoll, startPoll } from "../../src/collector/store.ts";
import { watch } from "../../src/collector/watchdog.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import anthropic from "../fixtures/bills/anthropic.json" with { type: "json" };
import cloudflare from "../fixtures/bills/cloudflare.json" with { type: "json" };
import openai from "../fixtures/bills/openai.json" with { type: "json" };
import spacexsi from "../fixtures/bills/spacexsi.json" with { type: "json" };
import { DB, rows, setting } from "./database.ts";

const CENT = DOLLAR / 100;
const OPENAI: BillSecrets = { OPENAI_ADMIN_KEY: "openai-key", OPENAI_PROJECT_ID: "proj_1" };
const CLOUDFLARE: BillSecrets = {
  CLOUDFLARE_BILLING_TOKEN: "cloudflare-key",
  CLOUDFLARE_ACCOUNT_ID: "account-1",
};
const ANTHROPIC: BillSecrets = {
  ANTHROPIC_ADMIN_KEY: "anthropic-key",
  ANTHROPIC_WORKSPACE_ID: "wrkspc_1",
};
const ALL: BillSecrets = {
  ...OPENAI,
  ...ANTHROPIC,
  XAI_MANAGEMENT_KEY: "xai-key",
  XAI_TEAM_ID: "team-1",
  ...CLOUDFLARE,
};

/** A time in December 2026. */
const at = (day: number, hour = 0) => new Date(Date.UTC(2026, 11, day, hour));

type Answer = object | number;

/** Reads the bills with the given answers, or HTTP statuses, by host. Returns what was asked. */
async function read(
  now: Date,
  secrets: BillSecrets,
  answers: Record<string, Answer> = {},
): Promise<{ url: string; init: RequestInit }[]> {
  const asked: { url: string; init: RequestInit }[] = [];
  await readBills(DB, secrets, {
    now: () => now,
    fetch: (url, init) => {
      asked.push({ url, init });
      const answer = answers[new URL(url).host] ?? 500;
      return Promise.resolve(
        typeof answer === "number"
          ? new Response(null, { status: answer })
          : new Response(JSON.stringify(answer)),
      );
    },
  });
  return asked;
}

/** OpenAI's answer with an amount in cents for each of the given days in December. */
const costs = (amounts: Record<number, number>) => ({
  "api.openai.com": {
    has_more: false,
    data: Object.entries(amounts).map(([day, cents]) => ({
      start_time: at(Number(day)).getTime() / 1_000,
      results: [{ amount: { value: cents / 100, currency: "usd" } }],
    })),
  },
});

/** Cloudflare's answer with an amount in cents for Workers AI on a day in December. */
const usage = (day: number, cents: number) => ({
  "api.cloudflare.com": {
    success: true,
    result: [
      {
        ServiceName: "Workers AI",
        ChargePeriodStart: at(day).toISOString(),
        ContractedCost: cents / 100,
        BillingCurrency: "USD",
      },
    ],
  },
});

/** Notes what the board counted itself on a day in December. */
const count = (source: string, day: number, nanos: number) =>
  DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES (?, ?, ?, 0)")
    .bind(at(day).toISOString().slice(0, 10), source, nanos)
    .run();

const setCentsAside = (cents: number, now: Date) =>
  setAside(
    DB,
    "openai",
    { setting: "real-requests", capped: false, highestCost: cents * CENT },
    now,
  );
const spent = async () => {
  const [sum] = await rows<{ nanos: number }>("SELECT sum(nanos) AS nanos FROM spending");
  return (sum?.nanos ?? NaN) / CENT;
};
const bills = () => rows("SELECT source, as_of, problem FROM bills ORDER BY source");

describe("What a bill is asked for", () => {
  test("nothing, until both its key and its id are set", async () => {
    expect(await read(at(27), {})).toEqual([]);
    expect(await read(at(27), { OPENAI_ADMIN_KEY: "openai-key" })).toEqual([]);
    expect(await read(at(27), { ...CLOUDFLARE, CLOUDFLARE_ACCOUNT_ID: "" })).toEqual([]);
    expect(await bills()).toEqual([]);
  });

  test("the last 31 days (UTC) of what runs under the id", async () => {
    const asked = await read(at(27, 12), ALL);
    const requests = asked.map(({ url, init: { method, headers, body } }) => {
      const { origin, pathname, searchParams } = new URL(url);
      const keyed = new Headers(headers);
      keyed.delete("user-agent");
      const sent = typeof body === "string" ? (JSON.parse(body) as unknown) : undefined;
      return [
        method,
        origin + pathname,
        Object.fromEntries(searchParams),
        Object.fromEntries(keyed),
        sent,
      ];
    });
    expect(requests).toEqual([
      [
        undefined,
        "https://api.openai.com/v1/organization/costs",
        { start_time: "1795737600", end_time: "1798416000", limit: "31", project_ids: "proj_1" },
        { authorization: "Bearer openai-key" },
        undefined,
      ],
      [
        undefined,
        "https://api.anthropic.com/v1/organizations/analytics/cost",
        {
          starting_at: "2026-11-27T00:00:00.000Z",
          ending_at: "2026-12-28T00:00:00.000Z",
          time_bucket_width: "1d",
          limit: "31",
          "workspace_ids[]": "wrkspc_1",
        },
        {
          "x-api-key": "anthropic-key",
          "anthropic-version": "2026-10-21",
          "anthropic-beta": "analytics-usage-cost-2026-08-24",
        },
        undefined,
      ],
      [
        "POST",
        "https://management-api.x.ai/v1/billing/teams/team-1/usage",
        {},
        { authorization: "Bearer xai-key", "content-type": "application/json" },
        {
          analyticsRequest: {
            timeRange: {
              startTime: "2026-11-27 00:00:00",
              endTime: "2026-12-28 00:00:00",
              timezone: "Etc/GMT",
            },
            timeUnit: "TIME_UNIT_DAY",
            values: [{ name: "usd", aggregation: "AGGREGATION_SUM" }],
            groupBy: [],
            filters: [],
          },
        },
      ],
      [
        undefined,
        "https://api.cloudflare.com/client/v4/accounts/account-1/billable-usage",
        { from: "2026-11-27", to: "2026-12-27" },
        { authorization: "Bearer cloudflare-key" },
        undefined,
      ],
    ]);
  });

  test("a key never follows a redirect", async () => {
    const asked = await read(at(27), ALL, { "api.openai.com": 302 });
    expect(new Set(asked.map(({ init }) => init.redirect))).toEqual(new Set(["manual"]));
    expect(await bills()).toContainEqual({
      source: "openai",
      as_of: null,
      problem: "refused: HTTP 302",
    });
  });
});

test("the bills of the documentation and the board's own estimates add up to the cent", async () => {
  const moved = (sample: object, from: string, to: string) =>
    JSON.parse(JSON.stringify(sample).replaceAll(from, to)) as object;
  const workersAi = { ...cloudflare.result[0], ServiceName: "Workers AI" };
  await count("openai", 17, 6 * CENT);
  await count("workers-ai", 1, 80 * CENT);
  await count("google", 26, 25 * CENT);
  await read(at(27, 12), ALL, {
    "api.openai.com": openai,
    "api.anthropic.com": moved({ ...anthropic, has_more: false }, "2026-09-01", "2026-12-02"),
    "management-api.x.ai": moved(spacexsi, "2025-10-", "2026-12-"),
    "api.cloudflare.com": moved(
      { ...cloudflare, result: [cloudflare.result[0], workersAi] },
      "2025-02-01",
      "2026-12-01",
    ),
  });
  const sums = "SELECT source, billed, sum(nanos) AS nanos FROM spending GROUP BY source, billed";
  expect(await rows(sums)).toEqual([
    { source: "anthropic", billed: 1, nanos: 412_800_000_000 },
    { source: "google", billed: 0, nanos: 250_000_000 },
    { source: "openai", billed: 1, nanos: 54_000_000 },
    { source: "spacexsi", billed: 1, nanos: 899_840_950 },
    { source: "workers-ai", billed: 1, nanos: 750_000_000 },
  ]);
  expect((await spent()).toFixed(0)).toBe("41475");
});

describe("A day on a bill", () => {
  test("counts beside what the board has counted beyond it, until the bill reaches a full day past it", async () => {
    await count("openai", 25, 10 * CENT);
    for (const [now, cents] of [
      [at(25, 12), 10],
      [at(26, 23), 10],
      [at(27), 4],
    ] as const) {
      await read(now, OPENAI, costs({ 25: 4 }));
      expect(await spent()).toBe(cents);
    }
  });

  test("never hides a call that started after the bill was read", async () => {
    await setting("real-requests", true);
    await setting("monthly-limit", 1);
    const first = await setCentsAside(10, at(27, 11));
    if (first === null) throw new Error("There was room.");
    await settle(DB, first, { nanos: 2 * CENT, tokens: 30 }).run();
    await read(at(27, 12), OPENAI, costs({ 27: 70 }));
    expect(await spent()).toBe(70);
    const held = await Promise.all(Array.from({ length: 9 }, () => setCentsAside(10, at(27, 13))));
    expect(held.filter((money) => money !== null)).toHaveLength(3);
    expect(await spent()).toBe(100);
  });

  test("costs what the board counted at most, where the bill covers the whole account", async () => {
    await count("workers-ai", 20, 5 * CENT);
    await read(at(27), CLOUDFLARE, usage(20, 30));
    expect(await spent()).toBe(5);
    await read(at(27), CLOUDFLARE, usage(20, 3));
    expect(await spent()).toBe(3);
    await read(at(27), CLOUDFLARE, usage(21, 30));
    expect(await spent()).toBe(5);
  });

  test("goes when the bill no longer names it, and stays when the reading no longer covers it", async () => {
    await read(at(27), OPENAI, costs({ 10: 3, 20: 4, 21: 6 }));
    const january10 = at(41);
    const days = () => rows("SELECT day, nanos FROM bill_days");
    await read(january10, OPENAI, costs({ 21: 7 }));
    expect(await days()).toEqual([
      { day: "2026-12-10", nanos: 3 * CENT },
      { day: "2026-12-21", nanos: 7 * CENT },
    ]);
    await read(january10, OPENAI, costs({ 10: 5 }));
    expect(await days()).toEqual([{ day: "2026-12-10", nanos: 5 * CENT }]);
  });
});

describe("A bill that can't be read", () => {
  beforeEach(async () => {
    await setting("real-requests", true);
    await setting("monthly-limit", 1);
  });

  test("leaves its last amounts for a day, and then no paid call goes out until it is back", async () => {
    await read(at(26, 12), OPENAI, costs({ 25: 40 }));
    await read(at(27, 12), OPENAI, { "api.openai.com": 503 });
    expect(await bills()).toEqual([
      { source: "openai", as_of: at(26, 12).toISOString(), problem: "refused: HTTP 503" },
    ]);
    expect(await spent()).toBe(40);
    expect(await setCentsAside(1, at(27, 12))).not.toBeNull();
    expect(await setCentsAside(1, at(27, 13))).toBeNull();
    await read(at(27, 14), OPENAI, costs({ 25: 40 }));
    expect(await setCentsAside(1, at(27, 14))).not.toBeNull();
    expect(await bills()).toEqual([
      { source: "openai", as_of: at(27, 14).toISOString(), problem: null },
    ]);
  });

  test("holds every paid call back from the first try on", async () => {
    expect(await setCentsAside(1, at(27))).not.toBeNull();
    await read(at(27), OPENAI, { "api.openai.com": { error: "none of this is a bill" } });
    expect(await bills()).toEqual([
      { source: "openai", as_of: null, problem: "malformed: The answer has more pages." },
    ]);
    expect(await setCentsAside(1, at(27))).toBeNull();
  });

  test("holds every paid call back, however current the others are", async () => {
    const both = { ...OPENAI, XAI_MANAGEMENT_KEY: "xai-key", XAI_TEAM_ID: "team-1" };
    const usage = { "management-api.x.ai": { timeSeries: [] } };
    await read(at(26), both, { ...costs({}), ...usage });
    expect(await setCentsAside(1, at(26))).not.toBeNull();
    await read(at(27, 1), both, usage);
    expect(await setCentsAside(1, at(27, 1))).toBeNull();
  });

  test("counts from the time that its amounts reach, not from the time it was read", async () => {
    const reaching = (time: Date | null) => ({
      "api.anthropic.com": {
        ...anthropic,
        data: [],
        has_more: false,
        data_refreshed_at: time?.toISOString() ?? null,
      },
    });
    await read(at(27, 12), ANTHROPIC, reaching(at(26, 11)));
    expect(await setCentsAside(1, at(27, 12))).toBeNull();
    for (const time of [at(29), null]) {
      await read(at(27, 12), ANTHROPIC, reaching(time));
      expect(await setCentsAside(1, at(27, 12))).not.toBeNull();
      expect(await bills()).toEqual([
        { source: "anthropic", as_of: at(27, 12).toISOString(), problem: null },
      ]);
    }
  });

  test("holds nothing back once its key is gone, and what the board counted stands in for it", async () => {
    await count("openai", 20, 10 * CENT);
    await read(at(25), OPENAI, costs({ 20: 40 }));
    expect(await spent()).toBe(40);
    expect(await setCentsAside(1, at(27))).toBeNull();
    await read(at(27), {});
    expect(await bills()).toEqual([]);
    expect(await spent()).toBe(10);
    expect(await setCentsAside(1, at(27))).not.toBeNull();
  });

  test("raises an alarm after a day, which clears once the bill is back", async () => {
    const look = async (now: Date) => {
      await startPoll(DB, now, now);
      await finishPoll(DB, now, new Map(), now);
      await watch(DB, { pages: {}, providers: [], platforms: [] }, now);
      return rows(
        "SELECT subject, cleared_at IS NULL AS open FROM alarms WHERE kind = 'stale source'",
      );
    };
    await read(at(26, 12), OPENAI);
    expect(await look(at(27, 12))).toEqual([]);
    await read(at(27, 13), OPENAI);
    expect(await look(at(27, 13))).toEqual([{ subject: "openai bill", open: 1 }]);
    await read(at(27, 14), OPENAI, costs({}));
    expect(await look(at(27, 14))).toEqual([{ subject: "openai bill", open: 0 }]);
  });
});
