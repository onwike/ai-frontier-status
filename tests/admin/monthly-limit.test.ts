import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { budgetAt } from "../../src/collector/spending.ts";
import { publishSpending } from "../../src/collector/spending-figures.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { DB, PAGES, rows } from "../collector/database.ts";
import { wordsOf } from "../looks/markup.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";
import { send, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("monthly limit");
  await publishKeys(key);
  token = await tokenOf(key);
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const choose = (dollars: string) => send(token, "/monthly-limit", { dollars });
const spend = (cents: number) =>
  DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES ('2026-12-17', 'google', ?, 0)")
    .bind((cents * DOLLAR) / 100)
    .run();
const audit = () => rows("SELECT who, name, old, new FROM audit ORDER BY id");
const read = async () => (await visit(token)).text();
/** What stands in the field of the console, and the limit that the collector keeps to. */
const limits = async () => [
  /<input[^>]*name="dollars"[^>]*value="([^"]*)"/.exec(await read())?.[1],
  (await budgetAt(DB, new Date())).limit,
];

test("the limit is empty until somebody sets one, and each change leaves a row in the audit", async () => {
  expect(await limits()).toEqual(["", null]);
  const response = await choose("25");
  expect([response.status, response.headers.get("Location")]).toEqual([303, "/#monthly-limit"]);
  expect(await limits()).toEqual(["25", 25 * DOLLAR]);
  await choose("40");
  expect(await limits()).toEqual(["40", 40 * DOLLAR]);
  expect(await audit()).toEqual([
    { who: OWNER, name: "monthly-limit", old: "null", new: "25" },
    { who: OWNER, name: "monthly-limit", old: "25", new: "40" },
  ]);
});

test.each(["1", "1000"])("a limit of %s dollars is on offer", async (dollars) => {
  expect((await choose(dollars)).status).toBe(303);
  expect(await limits()).toEqual([dollars, Number(dollars) * DOLLAR]);
});

test.each([
  ...["", "0", "-30", "1001", "2.5", "Infinity"],
  ...["ten", "30abc", " 30", "0x10", "1e3", "1000.00000000000001"],
])("a limit of %j dollars changes nothing", async (dollars) => {
  await choose("25");
  expect((await choose(dollars)).status).toBe(400);
  expect(await limits()).toEqual(["25", 25 * DOLLAR]);
  expect(await audit()).toHaveLength(1);
});

test("the limit stays as it is without a valid token or a number", async () => {
  expect((await send(null, "/monthly-limit", { dollars: "25" })).status).toBe(403);
  expect((await send(token, "/monthly-limit", {})).status).toBe(400);
  expect(await limits()).toEqual(["", null]);
});

test("what the public site reads is the same under every limit", async () => {
  /** Everything in its store, after a change of the look and a run of the collector. */
  const stored = async () => {
    await send(token, "/look", { look: "orbit" });
    await publishSpending(DB, PAGES, new Date());
    const { keys } = await PAGES.list();
    return Promise.all(keys.map(async ({ name }) => [name, await PAGES.get(name)]));
  };
  await spend(499.5);
  await DB.prepare("INSERT INTO account_requests VALUES (1, 100, ?)")
    .bind(new Date().toISOString())
    .run();
  const before = await stored();
  expect(before).toEqual([
    ["settings", '{"look":"orbit"}'],
    ["spending", expect.stringContaining('"spentDollars":5.05,')],
  ]);
  for (const dollars of ["5", "50"]) {
    await choose(dollars);
    expect(await stored()).toEqual(before);
  }
});

test("the console shows what the month has cost, unless a bill hasn't been read for a day", async () => {
  const spent = async () =>
    /Spent on AI calls this month (.+) Monthly limit/.exec(wordsOf(await read()))?.[1];
  expect(await spent()).toBe("$0.00");
  await spend(426.7);
  expect(await spent()).toBe("$4.27");
  await DB.prepare("INSERT INTO bills (source, watched_from, as_of) VALUES ('openai', ?, ?)")
    .bind("2026-12-01", "2026-12-16T18:30:59.000Z")
    .run();
  expect(await spent()).toBe("No data");
});
