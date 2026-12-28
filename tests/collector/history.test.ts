import { describe, expect, test } from "vitest";
import { saveFigures } from "../../src/collector/figures.ts";
import type { Gather } from "../../src/collector/gather.ts";
import { expireRows, KEEP_DAYS } from "../../src/collector/retention.ts";
import { expireSnapshots, saveSnapshot } from "../../src/collector/snapshots.ts";
import { finishPoll, startPoll } from "../../src/collector/store.ts";
import type { State } from "../../src/domain/state.ts";
import { COPY } from "../../src/pages/copy.ts";
import { DB, rows, SNAPSHOTS } from "./database.ts";

const MINUTE = 60_000;
const DAY = 86_400_000;
const midnight = new Date("2026-12-27T00:00:00Z");
const after = (ms: number) => new Date(midnight.getTime() + ms);

/** One poll every 5 minutes, with the state that the test gives each minute. */
async function pollsOf(from: number, to: number, stateAt: (minute: number) => State | null) {
  for (let minute = from; minute < to; minute += 5) {
    const state = stateAt(minute);
    const at = after(minute * MINUTE);
    await startPoll(DB, at, at);
    await finishPoll(DB, at, new Map(state === null ? [] : [["acme/api", state]]), at);
    await saveFigures(DB, ["acme/api"], at);
  }
}
const minutes = "normal_ms / 60000 AS normal, down_ms / 60000 AS down, known_ms / 60000 AS known";
const hours = () => rows(`SELECT substr(hour, 1, 13) AS hour, ${minutes} FROM hours`);
const days = () => rows(`SELECT day, ${minutes} FROM days`);

describe("the figures", () => {
  test("of an hour count its states, and leave out time without a reading", async () => {
    await pollsOf(0, 60, (minute) => {
      if (minute < 20) return "Operational";
      if (minute < 35) return "Down";
      return minute < 45 ? "Degraded" : "Unknown";
    });
    expect(await hours()).toEqual([{ hour: "2026-12-27T00", normal: 20, down: 15, known: 45 }]);
  });

  test("of a day are those of its hours together, from its first poll on", async () => {
    await pollsOf(0, 5, () => "Operational");
    expect(await days()).toEqual([{ day: "2026-12-27", normal: 15, down: 0, known: 15 }]);
    await pollsOf(5, 120, (minute) => (minute < 90 ? "Operational" : "Down"));
    expect(await hours()).toEqual([
      { hour: "2026-12-27T00", normal: 60, down: 0, known: 60 },
      { hour: "2026-12-27T01", normal: 30, down: 30, known: 60 },
    ]);
    expect(await days()).toEqual([{ day: "2026-12-27", normal: 90, down: 30, known: 120 }]);
  });

  test("start with the last reading of the hour before", async () => {
    await pollsOf(-5, 0, () => "Down");
    await pollsOf(10, 15, () => "Operational");
    expect(await days()).toEqual([
      { day: "2026-12-26", normal: 0, down: 5, known: 5 },
      { day: "2026-12-27", normal: 15, down: 10, known: 25 },
    ]);
  });
});

test("the history of one product is read without the others", async () => {
  const plan = await rows<{ detail: string }>(
    "EXPLAIN QUERY PLAN SELECT state FROM states WHERE reference = 'acme/api' AND scheduled_at >= '2026'",
  );
  expect(plan.map(({ detail }) => detail)).toEqual([
    "SEARCH states USING PRIMARY KEY (reference=? AND scheduled_at>?)",
  ]);
});

describe("the record of single polls", () => {
  const left = async () => {
    const tables = ["polls", "gathers", "states", "probes", "real_requests", "hours"];
    const counts = tables.map((table) => `(SELECT count(*) FROM ${table}) AS ${table}`);
    return (await rows(`SELECT ${counts.join(", ")}`))[0];
  };

  test("goes after 30 days with the real requests and the hourly figures, and the day's figures stay", async () => {
    await pollsOf(0, 10, () => "Operational");
    await DB.batch(
      [
        "INSERT INTO gathers SELECT scheduled_at, 'https://example.com', scheduled_at, 'read', '' FROM polls",
        "INSERT INTO probes SELECT scheduled_at, 'acme/api', 200, '{}', 12, 1 FROM polls",
        "INSERT INTO real_requests (provider, hour, model, sent_at) SELECT 'acme', scheduled_at, 'model', scheduled_at FROM polls",
      ].map((query) => DB.prepare(query)),
    );
    await expireRows(DB, after(30 * DAY));
    expect(await left()).toEqual({
      polls: 2,
      gathers: 2,
      states: 2,
      probes: 2,
      real_requests: 2,
      hours: 1,
    });
    await expireRows(DB, after(31 * DAY));
    expect(await left()).toEqual({
      polls: 2,
      gathers: 0,
      states: 0,
      probes: 0,
      real_requests: 0,
      hours: 0,
    });
    expect(await days()).toHaveLength(1);
  });
});

test("the board’s records about itself go after 90 days", async () => {
  const day = "2026-12-27";
  await DB.batch(
    [
      `INSERT INTO digests (day, closed_at) VALUES ('${day}', '${day}T13:00:00.000Z'), ('2026-12-28', '2026-12-28T13:00:00.000Z')`,
      `INSERT INTO alarms VALUES ('stale source', 'cleared', '${day}T07:00:00.000Z', '${day}T08:00:00.000Z', '${day}')`,
      `INSERT INTO alarms VALUES ('stale source', 'open', '${day}T07:00:00.000Z', NULL, '2026-12-28')`,
      `INSERT INTO polls (scheduled_at, started_at) VALUES ('${day}T07:00:00.000Z', '')`,
      `INSERT INTO disagreements VALUES ('over', '${day}T07:00:00.000Z', '${day}T08:00:00.000Z')`,
      `INSERT INTO disagreements VALUES ('open', '${day}T07:00:00.000Z', NULL)`,
      `INSERT INTO sends VALUES ('${day}', 'alarm', 1)`,
      `INSERT INTO neurons VALUES ('${day}', 10)`,
      `INSERT INTO costs (day, source, nanos, tokens) VALUES ('${day}', 'workers-ai', 110000, 40)`,
      `INSERT INTO bill_days (source, day, nanos, counted) VALUES ('openai', '${day}', 9, 9)`,
    ].map((query) => DB.prepare(query)),
  );
  const left = async () => {
    const queries = [
      "day FROM digests",
      "subject FROM alarms",
      "substr(scheduled_at, 1, 10) FROM polls",
      "reference FROM disagreements ORDER BY 1 DESC",
      "day FROM sends",
      "day FROM neurons",
      "day FROM costs",
      "day FROM bill_days",
    ];
    const found = await Promise.all(queries.map((query) => rows<object>(`SELECT ${query}`)));
    return found.map((entries) => entries.map((entry) => Object.values(entry)[0] as string));
  };
  await expireRows(DB, after(90 * DAY));
  expect(await left()).toEqual([
    [day, "2026-12-28"],
    ["cleared", "open"],
    [day],
    ["over", "open"],
    [day],
    [day],
    [day],
    [day],
  ]);
  await expireRows(DB, after(92 * DAY));
  expect(await left()).toEqual([["2026-12-28"], ["open"], [], ["open"], [], [], [], []]);
});

describe("snapshots", () => {
  const gathers: Gather[] = [
    {
      url: "https://status.example.com/",
      at: midnight,
      outcome: "malformed",
      detail: "No list.",
      body: "<html>",
    },
  ];
  const save = (at: Date, state: State) =>
    saveSnapshot(SNAPSHOTS, at, gathers, new Map([["acme/api", state]]));
  const keys = async () => (await SNAPSHOTS.list()).objects.map(({ key }) => key);

  test("hold every answer as it came", async () => {
    await save(midnight, "Operational");
    const object = await SNAPSHOTS.get("quiet/2026-12-27T00:00:00.000Z.json.gz");
    const text = await new Response(
      object?.body.pipeThrough(new DecompressionStream("gzip")),
    ).text();
    expect(JSON.parse(text)).toMatchObject({
      states: { "acme/api": "Operational" },
      feeds: [{ url: "https://status.example.com/", outcome: "malformed", body: "<html>" }],
    });
  });

  test("lie under the time for which their poll was due", async () => {
    await save(after(40_000), "Operational");
    expect(await keys()).toEqual(["quiet/2026-12-27T00:00:00.000Z.json.gz"]);
  });

  test("go after 30 days unless the poll found trouble", async () => {
    await save(midnight, "Operational");
    await save(after(5 * MINUTE), "Down");
    await save(after(DAY), "Operational");
    await expireSnapshots(SNAPSHOTS, after(30 * DAY + 10 * MINUTE));
    expect(await keys()).toEqual([
      "quiet/2026-12-28T00:00:00.000Z.json.gz",
      "trouble/2026-12-27T00:05:00.000Z.json.gz",
    ]);
  });
});

test("the page about the data gives the time that a snapshot stays", () => {
  const expiry = `Each full snapshot expires after ${String(KEEP_DAYS)} days`;
  expect(COPY.data.retention.text[0]).toContain(expiry);
});
