import { describe, expect, test } from "vitest";
import { saveDays } from "../../src/collector/days.ts";
import type { Gather } from "../../src/collector/gather.ts";
import { expireRows } from "../../src/collector/retention.ts";
import { expireSnapshots, saveSnapshot } from "../../src/collector/snapshots.ts";
import { finishPoll, startPoll } from "../../src/collector/store.ts";
import type { State } from "../../src/domain/state.ts";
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
  }
}
const days = () =>
  rows("SELECT day, normal_ms / 60000 AS normal, known_ms / 60000 AS known FROM days");

describe("the figures of a day", () => {
  test("count normal operation, and leave out time without a reading", async () => {
    await pollsOf(0, 120, (minute) =>
      minute < 60 ? "Operational" : minute < 90 ? "Down" : "Unknown",
    );
    await saveDays(DB, after(DAY));
    expect(await days()).toEqual([{ day: "2026-12-27", normal: 60, known: 90 }]);
  });

  test("start with the last reading of the day before", async () => {
    await pollsOf(-10, 0, () => "Operational");
    await saveDays(DB, after(DAY));
    await pollsOf(10, 20, () => "Operational");
    await DB.exec("DELETE FROM days WHERE day = '2026-12-27'");
    await saveDays(DB, after(DAY));
    expect(await days()).toContainEqual({ day: "2026-12-27", normal: 30, known: 30 });
  });

  test("aren't written before the day is over, and only once", async () => {
    await pollsOf(0, 10, () => "Operational");
    await saveDays(DB, after(DAY - 1));
    expect(await days()).toEqual([]);
    await saveDays(DB, after(DAY));
    await saveDays(DB, after(2 * DAY));
    expect(await days()).toHaveLength(1);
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
    const tables = ["polls", "gathers", "states", "probes"];
    const counts = tables.map((table) => `(SELECT count(*) FROM ${table}) AS ${table}`);
    return (await rows(`SELECT ${counts.join(", ")}`))[0];
  };
  const late = after(31 * DAY);

  test("goes after 30 days, and the day's figures stay", async () => {
    await pollsOf(0, 10, () => "Operational");
    await DB.batch(
      [
        "INSERT INTO gathers SELECT scheduled_at, 'https://example.com', scheduled_at, 'read', '' FROM polls",
        "INSERT INTO probes SELECT scheduled_at, 'acme/api', 200, '{}', 12 FROM polls",
      ].map((query) => DB.prepare(query)),
    );
    await saveDays(DB, late);
    await expireRows(DB, after(30 * DAY));
    expect(await left()).toEqual({ polls: 2, gathers: 2, states: 2, probes: 2 });
    await expireRows(DB, late);
    expect(await left()).toEqual({ polls: 0, gathers: 0, states: 0, probes: 0 });
    expect(await days()).toHaveLength(1);
  });

  test("keeps the states of a day that has no figures yet", async () => {
    await pollsOf(0, 10, () => "Operational");
    await expireRows(DB, late);
    expect(await left()).toMatchObject({ states: 2 });
    await saveDays(DB, late);
    expect(await days()).toEqual([{ day: "2026-12-27", normal: 20, known: 20 }]);
  });
});

test("the record of alarms, digests, emails and neurons goes after 90 days", async () => {
  const day = "2026-12-27";
  await DB.batch(
    [
      `INSERT INTO digests (day, closed_at) VALUES ('${day}', '${day}T13:00:00.000Z'), ('2026-12-28', '2026-12-28T13:00:00.000Z')`,
      `INSERT INTO alarms VALUES ('stale source', 'cleared', '${day}T07:00:00.000Z', '${day}T08:00:00.000Z', '${day}')`,
      `INSERT INTO alarms VALUES ('stale source', 'open', '${day}T07:00:00.000Z', NULL, '2026-12-28')`,
      `INSERT INTO sends VALUES ('${day}', 'alarm', 1)`,
      `INSERT INTO neurons VALUES ('${day}', 10)`,
    ].map((query) => DB.prepare(query)),
  );
  const left = async () => {
    const queries = [
      "day FROM digests",
      "subject FROM alarms",
      "day FROM sends",
      "day FROM neurons",
    ];
    const found = await Promise.all(queries.map((query) => rows<object>(`SELECT ${query}`)));
    return found.map((entries) => entries.map((entry) => Object.values(entry)[0] as string));
  };
  await expireRows(DB, after(90 * DAY));
  expect(await left()).toEqual([[day, "2026-12-28"], ["cleared", "open"], [day], [day]]);
  await expireRows(DB, after(92 * DAY));
  expect(await left()).toEqual([["2026-12-28"], ["open"], [], []]);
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
