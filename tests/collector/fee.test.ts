import { expect, test } from "vitest";
import { countRequests, feeShare } from "../../src/collector/fee.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { DB, rows } from "./database.ts";
import { logsWith, WORKERS } from "./logs.ts";

const NOON = new Date("2026-12-27T12:00:00.000Z");
const later = (hours: number) => new Date(NOON.getTime() + hours * 3_600_000);
/** Counts what the binding answers with, and returns the queries that it got. */
async function count(answer: Record<string, unknown>[], at = NOON) {
  const { asked, logs } = logsWith(...answer);
  await countRequests(DB, logs, WORKERS, at);
  return asked;
}

test("the share of the fee is as large as the board's share of the requests", async () => {
  await count([{ board: 3, account: 12 }]);
  expect(await feeShare(DB, NOON)).toBe(1.25 * DOLLAR);
  await count([{ board: 1, account: 3 }], later(24));
  expect(await feeShare(DB, later(24))).toBe(1_666_666_667);
});

const PERIOD = { from: "2026-11-27T12:00:00.000Z", to: "2026-12-27T12:00:00.000Z" };

test("the board's requests are counted by address, without the files that reach no Worker", async () => {
  const [board] = await count([{ board: 3, account: 12 }]);
  expect(board?.params).toEqual({
    ...PERIOD,
    site: "ai-frontier-status.%",
    admin: "ai-frontier-status-admin.%",
  });
  for (const part of [
    "COUNT(*) AS board FROM events.httpRequests",
    "timestamp >= $from AND timestamp < $to",
    "clientRequestHttpHost LIKE $site AND clientRequestPath NOT LIKE '/assets/%'",
    "OR clientRequestHttpHost LIKE $admin",
  ]) {
    expect(board?.query).toContain(part);
  }
  expect(board?.query).not.toContain("scriptName");
});

test("the account's requests are those to every Worker but the contact Worker, over the same time", async () => {
  const [, account, ...more] = await count([{ board: 3, account: 12 }]);
  expect(more).toEqual([]);
  expect(account?.params).toEqual({ ...PERIOD, contact: WORKERS.contact });
  for (const part of [
    "COUNT(*) AS account FROM events.workersInvocations",
    "timestamp >= $from AND timestamp < $to",
    "invocationType = 'fetch' AND scriptName <> $contact",
  ]) {
    expect(account?.query).toContain(part);
  }
});

test("the board pays no more than the whole fee when both counts are estimates", async () => {
  await count([{ board: 13, account: 12 }]);
  expect(await feeShare(DB, NOON)).toBe(5 * DOLLAR);
});

test("a count holds for a day, and the next one takes its place", async () => {
  await count([{ board: 3, account: 12 }]);
  expect(await count([{ board: 6, account: 12 }], later(23.9))).toEqual([]);
  expect(await count([{ board: 6, account: 12 }], later(24))).toHaveLength(2);
  expect(await rows("SELECT * FROM account_requests")).toEqual([
    { board: 6, account: 12, counted_at: later(24).toISOString() },
  ]);
});

test("the share is unknown before the first count, and once the last one is two days old", async () => {
  expect(await feeShare(DB, NOON)).toBeNull();
  await count([{ board: 3, account: 12 }]);
  expect(await feeShare(DB, later(48))).toBe(1.25 * DOLLAR);
  expect(await feeShare(DB, later(48.1))).toBeNull();
});

test.each<[string, Record<string, unknown>[], string]>([
  ["no row", [], "data is empty."],
  [
    "no request to the board",
    [{ board: 0, account: 12 }],
    "The count has no request to the board.",
  ],
  ["a word for a number", [{ board: "3", account: 12 }], "data[0].board isn't a number."],
])("an answer with %s leaves the last count", async (_, answer, message) => {
  await count([{ board: 3, account: 12 }]);
  await expect(count(answer, later(24))).rejects.toThrow(message);
  expect(await feeShare(DB, later(24))).toBe(1.25 * DOLLAR);
});
