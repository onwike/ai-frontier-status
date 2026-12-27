import { describe, expect, test } from "vitest";
import { saveDays } from "../../src/collector/days.ts";
import type { Gather } from "../../src/collector/gather.ts";
import { expireRows, KEEP_DAYS } from "../../src/collector/retention.ts";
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

test("single polls go after 30 days, once their day has its figures", async () => {
  const count = () =>
    rows("SELECT (SELECT count(*) FROM polls) AS polls, (SELECT count(*) FROM states) AS states");
  await pollsOf(0, 10, () => "Operational");
  const late = after((KEEP_DAYS + 1) * DAY);
  await expireRows(DB, late);
  expect(await count()).toEqual([{ polls: 2, states: 2 }]);
  await saveDays(DB, late);
  await expireRows(DB, after(KEEP_DAYS * DAY));
  expect(await count()).toEqual([{ polls: 2, states: 2 }]);
  await expireRows(DB, late);
  expect(await count()).toEqual([{ polls: 0, states: 0 }]);
  expect(await days()).toHaveLength(1);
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
    await expireSnapshots(SNAPSHOTS, after(KEEP_DAYS * DAY + 10 * MINUTE));
    expect(await keys()).toEqual([
      "quiet/2026-12-28T00:00:00.000Z.json.gz",
      "trouble/2026-12-27T00:05:00.000Z.json.gz",
    ]);
  });
});
