import { beforeEach, expect, test } from "vitest";
import { publishSpending, spendingData } from "../../src/collector/spending-figures.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { DB, PAGES, setting } from "./database.ts";

const CENT = DOLLAR / 100;
const NOW = new Date("2026-12-27T12:00:00Z");

const cost = (source: string, day: string, cents: number, tokens = 0) =>
  DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES (?, ?, ?, ?)")
    .bind(day, source, cents * CENT, tokens)
    .run();
const bill = async (source: string, asOf: string, days: Record<string, number>) => {
  await DB.prepare("INSERT INTO bills (source, watched_from, as_of) VALUES (?, '2026-12-01', ?)")
    .bind(source, asOf)
    .run();
  for (const [day, cents] of Object.entries(days)) {
    await DB.prepare("INSERT INTO bill_days (source, day, nanos, counted) VALUES (?, ?, ?, 0)")
      .bind(source, day, cents * CENT)
      .run();
  }
};

/** Notes how many of 100 requests went to the board. Each one is worth 5 cents of the fee. */
const count = (board: number, at = NOW) =>
  DB.batch([
    DB.prepare("DELETE FROM account_requests"),
    DB.prepare("INSERT INTO account_requests VALUES (?, 100, ?)").bind(board, at.toISOString()),
  ]);
beforeEach(() => count(2));

test("a board without a paid call has spent its share of the fee", async () => {
  expect(await spendingData(DB, NOW)).toEqual({
    computedAt: NOW.toISOString(),
    month: "2026-12",
    spentDollars: 0.1,
    feeDollars: 0.1,
    estimatedDollars: 0.1,
    tokensToday: 0,
  });
});

test("the cost of the month adds up the bills and the calls that aren't on one yet", async () => {
  await cost("openai", "2026-12-20", 7);
  await cost("openai", "2026-12-27", 2);
  await bill("openai", "2026-12-27T11:00:00.000Z", { "2026-11-30": 90, "2026-12-20": 5 });
  await cost("google", "2026-12-01", 3);
  expect(await spendingData(DB, NOW)).toMatchObject({ spentDollars: 0.2 });
});

test("the part of the month's cost that no bill names yet has a figure of its own", async () => {
  const estimated = async () => (await spendingData(DB, NOW)).estimatedDollars;
  await cost("google", "2026-11-30", 3);
  await cost("openai", "2026-12-20", 7);
  await bill("openai", "2026-12-27T11:00:00.000Z", { "2026-12-20": 5 });
  expect(await estimated()).toBe(0.1);
  await cost("openai", "2026-12-27", 2);
  await cost("google", "2026-12-01", 3);
  expect(await estimated()).toBe(0.15);
  await cost("spacexsi", "2026-12-27", 0.2);
  expect(await estimated()).toBe(0.152);
});

test("the cost of the month is in dollars, to the cent", async () => {
  await cost("google", "2026-12-20", 426.7);
  expect(await spendingData(DB, NOW)).toMatchObject({ spentDollars: 4.37 });
});

test("a bill that isn't current leaves the cost of the month unknown", async () => {
  await cost("google", "2026-12-27", 3, 48);
  await bill("openai", "2026-12-26T11:59:59.000Z", { "2026-12-20": 5 });
  expect(await spendingData(DB, NOW)).toMatchObject({ spentDollars: null, tokensToday: 48 });
});

test("the cost of the month is unknown while the share of the fee is", async () => {
  await cost("google", "2026-12-27", 3, 48);
  await count(2, new Date("2026-12-25T11:59:59Z"));
  expect(await spendingData(DB, NOW)).toMatchObject({
    spentDollars: null,
    feeDollars: null,
    tokensToday: 48,
  });
});

test("the cost begins anew with the month, and the tokens with the day (UTC)", async () => {
  await count(2, new Date("2026-12-31T12:00:00Z"));
  await cost("openai", "2026-12-30", 100, 500);
  await cost("openai", "2026-12-31", 100, 30);
  await cost("workers-ai", "2026-12-31", 100, 1_200);
  expect(await spendingData(DB, new Date("2026-12-31T23:59:59.999Z"))).toMatchObject({
    month: "2026-12",
    spentDollars: 3.1,
    tokensToday: 1_230,
  });
  expect(await spendingData(DB, new Date("2027-01-01T00:00:00Z"))).toMatchObject({
    month: "2027-01",
    spentDollars: 0.1,
    tokensToday: 0,
  });
});

test("the entry for the pages is the same under every limit, and after a real request", async () => {
  await cost("openai", "2026-12-20", 499.5);
  const entries = [];
  for (const limit of [undefined, 5, 50]) {
    await setting("monthly-limit", limit);
    await publishSpending(DB, PAGES, NOW);
    entries.push(await PAGES.get("spending", "json"));
  }
  await setting("real-requests", true);
  await DB.prepare(
    `INSERT INTO real_requests (provider, hour, model, sent_at, answered, nanos, problem)
     VALUES ('openai', ?1, 'a model', ?1, 0, 0, 'refused: HTTP 500')`,
  )
    .bind("2026-12-27T11:00:00.000Z")
    .run();
  await publishSpending(DB, PAGES, NOW);
  entries.push(await PAGES.get("spending", "json"));
  const data = await spendingData(DB, NOW);
  expect(entries).toEqual([data, data, data, data]);
});
