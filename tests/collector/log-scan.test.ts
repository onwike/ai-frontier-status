import { expect, test } from "vitest";
import { scanLogs } from "../../src/collector/log-scan.ts";
import { expireRows } from "../../src/collector/retention.ts";
import { DB, rows } from "./database.ts";
import { entry, logsWith, WORKERS } from "./logs.ts";

/** The first run on December 27, or so many days and minutes later. */
const run = (days = 0, minutes = 0) => new Date(Date.UTC(2026, 11, 27 + days, 11, 14 + minutes));
const findings = () =>
  rows("SELECT worker, level, message, first_at, last_at, count FROM findings ORDER BY id");

async function scan(at: Date, ...entries: object[]) {
  const { asked, logs } = logsWith(...entries.map((changes) => entry(changes)));
  await scanLogs(DB, logs, WORKERS, at);
  return asked;
}

test("the scan asks for the warnings and errors of the board's own Workers, over 24 full hours", async () => {
  expect(await scan(run())).toEqual([
    {
      query:
        "SELECT scriptName AS worker, level, substring(message, 1, 1000) AS words, COUNT(*) AS count, " +
        "approx_min(timestamp) AS firstAt, approx_max(timestamp) AS lastAt FROM logs.workersLogs " +
        "WHERE timestamp >= $from AND timestamp < $to " +
        "AND scriptName LIKE 'ai-frontier-status%' " +
        "AND endsWith(scriptName, '-preview') = endsWith($collector, '-preview') " +
        "AND logType = 'cf-worker' AND level IN ('warn', 'error') " +
        "GROUP BY worker, level, words ORDER BY lastAt DESC LIMIT 1000",
      params: {
        from: "2026-12-26T11:00:00.000Z",
        to: "2026-12-27T11:00:00.000Z",
        collector: WORKERS.collector,
      },
    },
  ]);
});

test("a finding keeps its first time, and every scan adds to its count and moves its last time", async () => {
  await scan(run(), { words: "HTTP 500", level: "error" });
  await scan(
    run(1),
    {
      words: "HTTP 503",
      level: "error",
      count: 2,
      firstAt: "2026-12-28 08:00:00.000",
      lastAt: "2026-12-28 10:59:59.999",
    },
    {
      worker: WORKERS.admin,
      firstAt: "2026-12-28 09:00:00.000",
      lastAt: "2026-12-28 09:00:00.000",
    },
  );
  expect(await findings()).toEqual([
    {
      worker: "ai-frontier-status",
      level: "error",
      message: "HTTP 503",
      first_at: "2026-12-26T18:04:46.792Z",
      last_at: "2026-12-28T10:59:59.999Z",
      count: 5,
    },
    {
      worker: "ai-frontier-status-admin",
      level: "warning",
      message: "There is no page data yet.",
      first_at: "2026-12-28T09:00:00.000Z",
      last_at: "2026-12-28T09:00:00.000Z",
      count: 3,
    },
  ]);
});

test("the second run of a day asks the same and counts nothing twice", async () => {
  const asked = await scan(run(), {});
  const once = await findings();
  const late = { count: 4, lastAt: "2026-12-27 10:59:59.999" };
  expect(await scan(run(0, 30), late)).toEqual(asked);
  expect(await findings()).toEqual(once);
});

test("a day without an entry leaves the findings as they are", async () => {
  await scan(run(), {});
  await scan(run(1));
  expect(await findings()).toHaveLength(1);
});

test("a finding goes once it's 30 days without a new entry", async () => {
  await scan(run(), { lastAt: "2026-12-27 10:59:59.999" }, { level: "error" });
  await expireRows(DB, new Date("2027-01-26T10:59:59.999Z"));
  expect(await findings()).toMatchObject([{ level: "warning" }]);
  await expireRows(DB, new Date("2027-01-26T11:00:00.000Z"));
  expect(await findings()).toEqual([]);
});

test("an answer that can't be read fails the run and changes nothing", async () => {
  await scan(run(), {});
  await expect(scan(run(1), { count: 2 }, { level: "fatal" })).rejects.toThrow(
    "data[1].level holds an unknown word.",
  );
  expect(await findings()).toMatchObject([{ count: 3 }]);
});
