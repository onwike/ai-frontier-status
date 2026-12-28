import { describe, expect, test } from "vitest";
import { readHistories } from "../../src/collector/notices.ts";
import { pageData } from "../../src/collector/publish.ts";
import { expireRows } from "../../src/collector/retention.ts";
import { watch } from "../../src/collector/watchdog.ts";
import { finishPoll, saveGathers, startPoll } from "../../src/collector/store.ts";
import type { Catalog } from "../../src/domain/catalog.ts";
import type { State } from "../../src/domain/state.ts";
import { liveBoard } from "../../src/pages/live-board.ts";
import { DB, rows } from "./database.ts";

const named = { url: "https://example.com/", checked: "2026-12-27" };
const page = (name: string) => ({
  url: `https://${name}.example.com/`,
  namedBy: named,
  feeds: [{ format: "statuspage" as const, url: `https://${name}.example.com/summary.json` }],
  history: { format: "statuspage" as const, url: `https://${name}.example.com/incidents.json` },
});
const CATALOG: Catalog = {
  pages: {
    acme: page("acme"),
    other: page("other"),
    unnamed: { ...page("unnamed"), namedBy: null },
    none: { url: "https://none.example.com/", namedBy: named, feeds: [] },
  },
  providers: ["acme", "other"].map((id) => ({
    id,
    name: id,
    code: id.slice(0, 2),
    products: [
      {
        id: "api",
        name: "API",
        kind: "Developer platform",
        page: id,
        components: [{ id: `${id}-1`, name: "API" }],
        dependsOn: [],
      },
    ],
  })),
  platforms: [
    {
      id: "cloud",
      name: "Cloud",
      code: "CL",
      parts: [
        { id: "east", name: "East", page: "acme", components: [{ id: "acme-1", name: "API" }] },
      ],
    },
  ],
};
const [ACME, OTHER] = [
  "https://acme.example.com/incidents.json",
  "https://other.example.com/incidents.json",
];

const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 17, hour, minute));
const incident = (id: string, from: Date, to: Date | null, name = `Title ${id}`) => ({
  id,
  name,
  impact: "minor",
  status: to === null ? "investigating" : "resolved",
  incident_updates: [
    ...(to === null ? [] : [{ status: "resolved", body: "Resolved.", display_at: to }]),
    { status: "investigating", body: "Investigating.", display_at: from },
  ],
});

/** Reads the histories at the given time and returns the addresses that were asked. */
async function read(
  now: Date,
  answers: Partial<Record<string, object[] | string>> = {},
): Promise<string[]> {
  const asked: string[] = [];
  await readHistories(DB, CATALOG, {
    now: () => now,
    fetch: (url) => {
      asked.push(url);
      const answer = answers[url] ?? [];
      const body = typeof answer === "string" ? answer : JSON.stringify({ incidents: answer });
      return Promise.resolve(new Response(body));
    },
  });
  return asked.toSorted();
}

/** A finished poll in which Acme's API has the given state. */
async function poll(now: Date, state: State): Promise<void> {
  await startPoll(DB, now, now);
  await finishPoll(DB, now, new Map([["acme/api", state]]), now);
}
const titles = async () =>
  (await rows<{ title: string }>("SELECT notice ->> 'title' AS title FROM notices ORDER BY 1")).map(
    ({ title }) => title,
  );

describe("The histories", () => {
  test("of the pages that their providers name are read once a day", async () => {
    expect(await read(at(0))).toEqual([ACME, OTHER]);
    expect(await read(at(12))).toEqual([]);
    expect(await read(at(23, 59))).toEqual([]);
    expect(await read(at(24))).toEqual([ACME, OTHER]);
  });

  test("are read at every call during an incident on the page and for an hour after it", async () => {
    await read(at(0));
    await poll(at(1), "Degraded");
    expect(await read(at(1))).toEqual([ACME]);
    expect(await read(at(5))).toEqual([ACME]);
    await poll(at(6), "Operational");
    expect(await read(at(7))).toEqual([ACME]);
    expect(await read(at(7, 1))).toEqual([]);
  });

  test("are asked again at the next call after an answer that nobody can read", async () => {
    await read(at(0), { [ACME]: "<html></html>" });
    expect(await rows("SELECT page, read_at, problem FROM histories ORDER BY page")).toEqual([
      { page: "acme", read_at: null, problem: "malformed: The text isn't JSON." },
      { page: "other", read_at: at(0).toISOString(), problem: null },
    ]);
    expect(await read(at(0, 5))).toEqual([ACME]);
    expect(await rows("SELECT read_at, problem FROM histories WHERE page = 'acme'")).toEqual([
      { read_at: at(0, 5).toISOString(), problem: null },
    ]);
  });
});

describe("The notices", () => {
  test("stay when the page's list has moved on, and change when the page changes them", async () => {
    await read(at(0), {
      [ACME]: [incident("1", at(-9), at(-8)), incident("2", at(-2), null)],
      [OTHER]: [incident("1", at(-5), at(-4), "Another page")],
    });
    expect(await titles()).toEqual(["Another page", "Title 1", "Title 2"]);
    await read(at(24), { [ACME]: [incident("2", at(-2), at(3), "New title")] });
    expect(await titles()).toEqual(["Another page", "New title", "Title 1"]);
  });

  test("end when they were open and the page takes them back", async () => {
    await read(at(0), { [ACME]: [incident("1", at(-9), at(-8)), incident("2", at(-2), null)] });
    await read(at(24));
    const ends = "SELECT ended_at, notice ->> 'endedAt' AS endedAt FROM notices ORDER BY id";
    expect(await rows(ends)).toEqual(
      [at(-8), at(24)].map((end) => ({ ended_at: end.toISOString(), endedAt: end.toISOString() })),
    );
  });
});

test("an incident stays on file with its state, its times and what the status page wrote", async () => {
  await poll(at(1), "Down");
  await poll(at(2), "Operational");
  await read(at(2), {
    [ACME]: [incident("1", at(1), at(2)), incident("old", at(-9999), at(-9998))],
  });
  const onFile = async () => [
    await rows("SELECT * FROM incidents"),
    await rows("SELECT * FROM notices ORDER BY id"),
  ];
  const before = await onFile();
  expect(before.map(({ length }) => length)).toEqual([1, 2]);
  await expireRows(DB, at(100 * 366 * 24));
  expect(await onFile()).toEqual(before);
});

test("the page data gives an incident its title and its notices", async () => {
  await poll(at(1), "Degraded");
  await poll(at(2), "Operational");
  await poll(at(3), "Down");
  await read(at(3), {
    [ACME]: [incident("1", at(0, 58), at(2)), incident("2", at(-9), at(-8))],
    [OTHER]: [incident("3", at(3), null)],
  });
  const { incidents, notices } = await pageData(DB, CATALOG, at(4));
  expect(incidents).toEqual([
    { reference: "acme/api", openedAt: at(3).toISOString(), closedAt: null, worst: "Down" },
    {
      reference: "acme/api",
      openedAt: at(1).toISOString(),
      closedAt: at(2).toISOString(),
      worst: "Degraded",
      told: { title: "Title 1", notices: ["acme 1"] },
    },
  ]);
  expect(notices).toEqual({
    "acme 1": {
      title: "Title 1",
      steps: [
        { at: at(0, 58).toISOString(), text: "Investigating." },
        { at: at(2).toISOString(), text: "Resolved." },
      ],
    },
  });
});

test("a notice that is still open gives an open incident its title", async () => {
  await poll(at(1), "Degraded");
  await read(at(1), { [ACME]: [incident("1", at(1), null)] });
  const { incidents } = await pageData(DB, CATALOG, at(1));
  expect(incidents.map(({ told }) => told?.title)).toEqual(["Title 1"]);
});

/**
 * A finished poll in which Acme's API and the platform on the same page have the given state. The
 * other status page can always be read.
 */
async function polled(now: Date, state: State, isRead = true): Promise<void> {
  const feed = { url: "https://acme.example.com/summary.json", at: now };
  const other = { url: "https://other.example.com/summary.json", at: now };
  const reading = { states: new Map(), unnamed: "Operational" as const };
  await startPoll(DB, now, now);
  await saveGathers(DB, now, [
    isRead ? { ...feed, outcome: "read", reading } : { ...feed, outcome: "timeout", detail: "" },
    { ...other, outcome: "read", reading },
  ]);
  const states = ["acme", "acme/api", "cloud", "cloud/east"].map((one) => [one, state] as const);
  await finishPoll(DB, now, new Map(states), now);
}

describe("The last change", () => {
  const changed = async () => (await pageData(DB, CATALOG, at(14))).changed;
  const both = (time: Date) => ({ acme: time.toISOString(), "acme/api": time.toISOString() });

  test("of a provider and a product has the time that their status page gives", async () => {
    await polled(at(13, 10), "Operational");
    await polled(at(13, 15), "Degraded");
    expect(await changed()).toEqual({});
    await read(at(13, 15), { [ACME]: [incident("1", at(13, 13), null)] });
    expect(await changed()).toEqual(both(at(13, 13)));
  });

  test("back to normal has the end that the status page gives", async () => {
    await polled(at(13, 10), "Operational");
    await polled(at(13, 15), "Degraded");
    await polled(at(13, 40), "Degraded");
    await polled(at(13, 45), "Operational");
    const withEnd = async (end: Date | null) => {
      await read(at(13, 50), { [ACME]: [incident("1", at(13, 13), end)] });
      return changed();
    };
    expect(await withEnd(null)).toEqual({});
    expect(await withEnd(at(13, 38))).toEqual({});
    expect(await withEnd(at(13, 42))).toEqual(both(at(13, 42)));
    expect(await withEnd(at(13, 48))).toEqual({});
  });

  test("lies after the last good reading before it", async () => {
    await polled(at(12, 55), "Operational");
    await polled(at(13), "Operational");
    await polled(at(13, 5), "Operational", false);
    await polled(at(13, 10), "Operational", false);
    await polled(at(13, 15), "Degraded");
    await read(at(13, 15), { [ACME]: [incident("1", at(13, 3), null)] });
    expect(await changed()).toEqual(both(at(13, 3)));
    await read(at(13, 20), { [ACME]: [incident("1", at(12, 59), null)] });
    expect(await changed()).toEqual({});
  });

  test("is the one of the latest incident", async () => {
    await polled(at(13), "Operational");
    await polled(at(13, 5), "Degraded");
    await polled(at(13, 10), "Operational");
    await polled(at(13, 15), "Down");
    await read(at(13, 15), {
      [ACME]: [incident("1", at(13, 4), at(13, 8)), incident("2", at(13, 12), null)],
    });
    expect(await changed()).toEqual(both(at(13, 12)));
  });
});

describe("The last change of a product that has left its status page", () => {
  type Poll = [now: Date, state: State];
  const DOWN: Poll = [at(0, 5), "Down"];
  const LEFT: Poll = [at(0, 15), "Not listed"];
  /** The time that Acme and its API show after these polls, by their status page or else by the board. */
  const shownAfter = async (polls: Poll[]) => {
    for (const [now, state] of polls) await polled(now, state);
    const { ended, changed } = await pageData(DB, CATALOG, at(14));
    const shown = { ...ended, ...changed };
    expect(shown["acme/api"]).toBe(shown.acme);
    return shown.acme;
  };

  test.each<[string, Poll[], Date]>([
    ["is when it came back", [[at(3), "Operational"]], at(3)],
    [
      "stays there while it's normal",
      [
        [at(3), "Operational"],
        [at(9), "Operational"],
      ],
      at(3),
    ],
    [
      "is the last time it came back",
      [
        [at(3), "Operational"],
        [at(4), "Not listed"],
        [at(5), "Operational"],
      ],
      at(5),
    ],
    [
      "waits until its state is known",
      [
        [at(3), "Unknown"],
        [at(4), "Operational"],
      ],
      at(4),
    ],
    [
      "is the end of its trouble when it came back with some",
      [
        [at(3), "Degraded"],
        [at(4), "Operational"],
      ],
      at(4),
    ],
    [
      "is the end of a later incident",
      [
        [at(3), "Operational"],
        [at(4), "Degraded"],
        [at(5), "Operational"],
      ],
      at(5),
    ],
  ])("%s", async (_, polls, time) => {
    expect(await shownAfter([DOWN, LEFT, ...polls])).toBe(time.toISOString());
  });

  test("isn't the end that its status page gives for the incident before", async () => {
    await shownAfter([[at(0), "Operational"], DOWN]);
    await read(at(0, 14), { [ACME]: [incident("1", at(0, 4), at(0, 14))] });
    expect(await shownAfter([LEFT])).toBeUndefined();
    expect(await shownAfter([[at(3), "Operational"]])).toBe(at(3).toISOString());
  });

  test("is the end that its status page gives for a later incident", async () => {
    await shownAfter([DOWN, LEFT, [at(3), "Operational"], [at(4), "Down"], [at(4, 5), "Down"]]);
    await read(at(4, 9), { [ACME]: [incident("2", at(3, 59), at(4, 8))] });
    expect(await shownAfter([[at(4, 10), "Operational"]])).toBe(at(4, 8).toISOString());
  });

  test("needs no incident", async () => {
    expect(await shownAfter([LEFT, [at(3), "Operational"]])).toBe(at(3).toISOString());
  });

  test("stays once its polls are gone", async () => {
    await shownAfter([DOWN, LEFT, [at(3), "Operational"]]);
    await expireRows(DB, at(100 * 24));
    expect(await rows("SELECT * FROM states")).toEqual([]);
    expect(await shownAfter([])).toBe(at(3).toISOString());
  });

  test("is the same for a poll that a later one has overtaken", async () => {
    await shownAfter([DOWN, LEFT, [at(3), "Operational"]]);
    expect(await shownAfter([[at(2), "Not listed"]])).toBe(at(3).toISOString());
    await shownAfter([[at(5), "Not listed"]]);
    expect(await shownAfter([[at(4), "Operational"]])).toBeUndefined();
  });

  test("is where the strip begins to count", async () => {
    await shownAfter([DOWN, LEFT]);
    for (let minute = 0; minute <= 30; minute += 5) await polled(at(3, minute), "Operational");
    const reader = { now: at(3, 31), zone: "UTC" };
    const { providers } = liveBoard(await pageData(DB, CATALOG, reader.now), reader, "24h");
    expect(providers.find(({ id }) => id === "acme")).toMatchObject({
      change: "Changed 3:00 AM today",
      quartersLabel: "Last 24 hours in 15-minute steps: operational since 3:00 AM.",
    });
  });
});

test("a history that nobody could read for 25 hours raises an alarm until it's read again", async () => {
  const alarms = async (now: Date) => {
    await poll(now, "Operational");
    await watch(DB, CATALOG, now);
    return rows(
      "SELECT kind, subject FROM alarms WHERE kind = 'stale source' AND cleared_at IS NULL",
    );
  };
  await read(at(0), { [ACME]: "" });
  expect(await alarms(at(25))).toEqual([]);
  await read(at(25), { [ACME]: "" });
  expect(await alarms(at(25, 5))).toEqual([{ kind: "stale source", subject: ACME }]);
  await read(at(25, 5));
  expect(await alarms(at(25, 10))).toEqual([]);
});
