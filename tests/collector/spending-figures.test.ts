import { describe, expect, test } from "vitest";
import { setAside } from "../../src/collector/spending.ts";
import { publishSpending, spendingData } from "../../src/collector/spending-figures.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { DB, PAGES, setting } from "./database.ts";

const CENT = DOLLAR / 100;
const NOW = new Date("2026-12-27T12:00:00Z");

const cost = (source: string, day: string, cents: number, tokens = 0) =>
  DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES (?, ?, ?, ?)")
    .bind(day, source, cents * CENT, tokens)
    .run();
const bill = async (source: string, asOf: string | null, days: Record<string, number> = {}) => {
  await DB.prepare("INSERT INTO bills (source, watched_from, as_of) VALUES (?, '2026-12-01', ?)")
    .bind(source, asOf)
    .run();
  for (const [day, cents] of Object.entries(days)) {
    await DB.prepare("INSERT INTO bill_days (source, day, nanos, counted) VALUES (?, ?, ?, 0)")
      .bind(source, day, cents * CENT)
      .run();
  }
};

test("a board without a paid call has spent nothing", async () => {
  expect(await spendingData(DB, NOW)).toEqual({
    computedAt: NOW.toISOString(),
    month: "2026-12",
    spent: 0,
    estimated: 0,
    limitReached: false,
    sources: {},
    tokensToday: 0,
    realRequests: {},
  });
});

test("every source with a bill or a cost shows what it cost, and how much of that is an estimate", async () => {
  await cost("openai", "2026-11-30", 90);
  await cost("openai", "2026-12-20", 7);
  await cost("openai", "2026-12-27", 2);
  await bill("openai", "2026-12-27T11:00:00.000Z", { "2026-11-30": 90, "2026-12-20": 5 });
  await cost("google", "2026-12-01", 3);
  await bill("anthropic", "2026-12-27T08:00:00.000Z");
  const { spent, estimated, sources } = await spendingData(DB, NOW);
  expect({ spent, estimated }).toEqual({ spent: 0.1, estimated: 0.05 });
  expect(sources).toEqual({
    anthropic: { spent: 0, estimated: 0, billedUntil: "2026-12-27T08:00:00.000Z" },
    google: { spent: 0.03, estimated: 0.03, billedUntil: null },
    openai: { spent: 0.07, estimated: 0.02, billedUntil: "2026-12-27T11:00:00.000Z" },
  });
});

test("a bill that hasn't been read for a day leaves its source and the sum unknown", async () => {
  await setting("monthly-limit", 1);
  await cost("google", "2026-12-01", 3);
  await bill("openai", "2026-12-26T11:59:59.000Z", { "2026-12-20": 5 });
  await bill("spacexsi", null);
  const { spent, limitReached, sources } = await spendingData(DB, NOW);
  expect([spent, limitReached]).toEqual([null, null]);
  expect(Object.entries(sources).map(([source, { spent }]) => [source, spent])).toEqual([
    ["google", 0.03],
    ["openai", null],
    ["spacexsi", null],
  ]);
});

test("the tokens are those of the day (UTC)", async () => {
  await cost("openai", "2026-12-26", 1, 500);
  await cost("openai", "2026-12-27", 1, 30);
  await cost("workers-ai", "2026-12-27", 1, 1_200);
  expect((await spendingData(DB, new Date("2026-12-27T00:00:00Z"))).tokensToday).toBe(1_230);
  expect((await spendingData(DB, new Date("2026-12-28T00:00:00Z"))).tokensToday).toBe(0);
});

test("every provider shows the last real request that is over", async () => {
  const save = DB.prepare(
    `INSERT INTO real_requests
       (provider, hour, model, sent_at, answered, answered_ms, tokens, nanos, problem)
     VALUES (?1, ?2, 'a model', ?2, ?3, ?4, ?5, ?6, ?7)`,
  );
  await DB.batch([
    save.bind("openai", "2026-12-27T09:00:00.000Z", 0, null, null, 228_000, "timeout: 30000 ms"),
    save.bind("openai", "2026-12-27T10:00:00.000Z", 1, 640, 52, 11_600, null),
    save.bind("openai", "2026-12-27T11:00:00.000Z", null, null, null, null, null),
    save.bind("google", "2026-12-26T10:00:00.000Z", null, null, null, 0, "refused: HTTP 401"),
    save.bind("meta", "2026-12-27T11:00:00.000Z", null, null, null, null, null),
  ]);
  const model = "a model";
  expect((await spendingData(DB, NOW)).realRequests).toEqual({
    google: {
      at: "2026-12-26T10:00:00.000Z",
      model,
      answered: null,
      ms: null,
      tokens: null,
      cost: 0,
    },
    openai: {
      at: "2026-12-27T10:00:00.000Z",
      model,
      answered: true,
      ms: 640,
      tokens: 52,
      cost: 0.0000116,
    },
  });
});

describe("The limit", () => {
  test.each([98, 98.9, 99, 99.1, 100, 101])(
    "is reached once no paid call goes out: %d of 100 cents",
    async (cents) => {
      await setting("monthly-limit", 1);
      await cost("openai", "2026-12-20", cents);
      const { limitReached } = await spendingData(DB, NOW);
      const held = await setAside(DB, "openai", { on: true, capped: false, highestCost: 1 }, NOW);
      expect(limitReached).toBe(held === null);
      expect(limitReached).toBe(cents > 99);
    },
  );

  test("is never reached while none is set, and begins anew with the month", async () => {
    await cost("openai", "2026-12-20", 500);
    expect((await spendingData(DB, NOW)).limitReached).toBe(false);
    await setting("monthly-limit", 5);
    expect((await spendingData(DB, NOW)).limitReached).toBe(true);
    expect(await spendingData(DB, new Date("2027-01-01T00:00:00Z"))).toMatchObject({
      month: "2027-01",
      spent: 0,
      limitReached: false,
    });
  });

  test("stays out of the entry for the pages", async () => {
    await setting("monthly-limit", 7.77);
    await cost("openai", "2026-12-20", 5);
    await publishSpending(DB, PAGES, NOW);
    const entry = await PAGES.get("spending");
    expect(JSON.parse(entry ?? "")).toEqual(await spendingData(DB, NOW));
    expect(entry).not.toMatch(/7\.?77/);
  });
});
