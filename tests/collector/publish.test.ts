import { describe, expect, test } from "vitest";
import { saveFigures } from "../../src/collector/figures.ts";
import { finishJob } from "../../src/collector/jobs.ts";
import { probeAll } from "../../src/collector/probe.ts";
import { pageData, publish } from "../../src/collector/publish.ts";
import { finishPoll, saveGathers, startPoll } from "../../src/collector/store.ts";
import type { Catalog } from "../../src/domain/catalog.ts";
import type { State } from "../../src/domain/state.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { DB, PAGES, setting } from "./database.ts";

const checked = "2026-12-27";
const FEED = "https://status.example.com/api/v2/components.json";
const PROBE = "https://api.example.com/";
const CATALOG: Catalog = {
  pages: {
    acme: {
      url: "https://status.example.com/",
      namedBy: { url: "https://example.com/", checked },
      feeds: [{ format: "statuspage", url: FEED }],
    },
  },
  providers: ["acme", "other"].map((id) => ({
    id,
    name: id,
    code: id.slice(0, 2).toUpperCase(),
    products: [
      {
        id: "api",
        name: "API",
        kind: "Developer platform",
        page: "acme",
        components: [{ id: "1", name: "API" }],
        ...(id === "acme" && { probe: PROBE }),
        dependsOn: [],
      },
    ],
  })),
  platforms: [
    {
      id: "cloud",
      name: "Cloud",
      code: "CL",
      parts: [{ id: "east", name: "East", page: "acme", components: [] }],
    },
  ],
};

/** 11:32 in the morning. The polls of the tests are due from midnight on. */
const NOW = new Date("2026-12-27T11:32:10.000Z");
const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 0, minute));
const DAY = 24 * 60;

/** A finished poll with the given states. */
async function poll(minute: number, states: Record<string, State>): Promise<void> {
  await startPoll(DB, at(minute), at(minute));
  await finishPoll(DB, at(minute), new Map(Object.entries(states)), at(minute));
  await saveFigures(DB, Object.keys(states), at(minute));
}
const data = () => pageData(DB, CATALOG, NOW);

test("before the first poll the data names what the board covers and nothing else", async () => {
  const { catalog, polledAt, readings, slots, hours, days, incidents } = await data();
  expect(catalog).toEqual(CATALOG);
  expect([polledAt, readings, slots.states, hours, days, incidents]).toEqual([
    null,
    {},
    {},
    {},
    [],
    [],
  ]);
});

test("the entry holds the data as JSON", async () => {
  await poll(690, { acme: "Down" });
  await publish(DB, PAGES, CATALOG, NOW);
  const entry = await PAGES.get("board", "json");
  expect(entry).toEqual(JSON.parse(JSON.stringify(await data())));
  expect(entry).toMatchObject({ polledAt: "2026-12-27T11:30:00.000Z" });
});

describe("when the polls began", () => {
  /** A day with a reading of each reference, or without one. */
  const day = (date: string, known: number, ...references: string[]) =>
    DB.batch(
      references.map((reference) =>
        DB.prepare("INSERT INTO days VALUES (?, ?, 0, 0, ?)").bind(reference, date, known),
      ),
    );
  const began = async (now = NOW) => (await pageData(DB, CATALOG, now)).began;
  const states: Record<string, State> = { acme: "Operational", cloud: "Operational" };

  test("stands there with whose figures begin with them, whichever polls follow", async () => {
    await finishJob(DB, "probes", at(0));
    await day("2026-12-26", 1, "acme", "acme/api", "gone");
    await day("2026-12-26", 0, "cloud");
    expect(await began()).toBeNull();
    for (const minute of [5, 10, 690, DAY + 5]) {
      await poll(minute, states);
      // The pages go out before the job is on record.
      expect(await began(at(minute))).toEqual({ at: "2026-12-27T00:05:00.000Z", first: ["cloud"] });
      await finishJob(DB, "poll", at(minute));
    }
  });

  test("leaves out what joined the board later", async () => {
    await day("2026-12-26", 1, "cloud");
    await poll(5, { acme: "Operational" });
    await finishJob(DB, "poll", at(5));
    await poll(DAY + 5, { ...states, other: "Operational" });
    expect((await began(at(DAY + 5)))?.first).toEqual(["acme"]);
  });

  test("is gone once the charts hold nothing from before", async () => {
    await day("2026-12-26", 1, "acme");
    await poll(5, states);
    expect(await began(at(363 * DAY + 5))).not.toBeNull();
    expect(await began(at(364 * DAY + 5))).toBeNull();
  });
});

test("each slot of the last day holds a letter, and one without a poll a dash", async () => {
  const states: State[] = ["Operational", "Degraded", "Down", "Unknown", "Not listed"];
  for (const [index, state] of states.entries()) await poll(660 + index * 5, { "acme/api": state });
  await poll(690, { "acme/api": "Operational" });
  await poll(690 - DAY - 15, { "acme/api": "Down" });
  await poll(690 - DAY - 20, { "acme/api": "Down" });
  const { slots } = await data();
  expect(slots.since).toBe("2026-12-26T11:15:00.000Z");
  expect(slots.states).toEqual({ "acme/api": `x${"-".repeat(284)}odxun-o` });
});

test("the readings keep only the components that the catalog names", async () => {
  await startPoll(DB, at(690), at(690));
  const states = new Map([
    ["1", "Down" as const],
    ["2", "Down" as const],
  ]);
  const reading = { states, unnamed: "Not listed" as const };
  await saveGathers(DB, at(690), [{ url: FEED, at: at(690), outcome: "read", reading }]);
  expect((await data()).readings).toEqual({
    [FEED]: { readAt: at(690).toISOString(), states: [["1", "Down"]], unnamed: "Not listed" },
  });
});

describe("the figures", () => {
  /** A reading counts for a quarter of an hour. */
  const quarters = (count: number) => count * 15 * 60_000;

  test("of each reference are its finished hours, with those that went alike as one", async () => {
    for (const hour of [6, 7, 9, 10]) await poll(hour * 60, { acme: "Operational", gone: "Down" });
    await poll(10 * 60 + 15, { acme: "Degraded", other: "Unknown" });
    await poll(11 * 60, { acme: "Operational" });
    await poll(8 * 60, { "acme/api": "Down", cloud: "Down", "cloud/east": "Down" });
    await poll(9 * 60, { "acme/api": "Degraded" });
    await poll(10 * 60, { "acme/api": "Operational" });
    const run = (hour: string, hours: number, normal: number, down: number, known: number) => ({
      from: `2026-12-27T${hour}:00:00.000Z`,
      hours,
      normal: quarters(normal),
      down: quarters(down),
      known: quarters(known),
    });
    expect((await data()).hours).toEqual({
      acme: [run("06", 2, 1, 0, 1), run("09", 1, 1, 0, 1), run("10", 1, 1, 0, 2)],
      "acme/api": [run("08", 1, 0, 1, 1), run("09", 1, 0, 0, 1), run("10", 1, 1, 0, 1)],
      cloud: [run("08", 1, 0, 1, 1)],
      "cloud/east": [run("08", 1, 0, 1, 1)],
    });
  });

  test("of the finished days take all providers together, without products and platforms", async () => {
    await poll(600 - DAY, {
      acme: "Down",
      "acme/api": "Down",
      other: "Operational",
      cloud: "Down",
    });
    await poll(600, { acme: "Operational" });
    const sum = { normal: quarters(1), down: quarters(1), known: quarters(2) };
    expect((await data()).days).toEqual([{ from: "2026-12-26T00:00:00.000Z", ...sum }]);
  });

  test("go back 31 days by the hour and 364 by the day", async () => {
    for (const day of [1, 30, 31, 364, 365]) await poll(690 - day * DAY, { acme: "Operational" });
    await poll(720 - 31 * DAY, { acme: "Operational" });
    const { hours, days } = await data();
    expect(hours.acme?.map(({ from }) => from.slice(0, 13))).toEqual([
      "2026-11-26T12",
      "2026-11-27T11",
      "2026-12-26T11",
    ]);
    expect(days.map(({ from }) => from.slice(0, 10))).toEqual([
      "2025-12-28",
      "2026-11-26",
      "2026-11-27",
      "2026-12-26",
    ]);
  });
});

test("each probed product shows its response times, its last results and its count", async () => {
  const probe = (minute: number, status: number | null) => {
    let clock = at(minute).getTime();
    return probeAll(DB, CATALOG, at(minute), {
      fetch: () => {
        clock += 120;
        if (status === null) return Promise.reject(new TypeError("no answer"));
        return Promise.resolve(new Response(null, { status }));
      },
      now: () => new Date(clock),
    });
  };
  await probe(691 - 29 * DAY, 200);
  await probe(691 - 30 * DAY, 200);
  for (const [minute, status] of [
    [671, 200],
    [681, null],
    [686, 401],
    [691, 200],
  ] as const) {
    await probe(minute, status);
  }
  const { slots, probes } = await data();
  expect(slots.responses["acme/api"]?.slice(-6)).toEqual([null, 120, null, null, 120, 120]);
  expect(slots.responses["acme/api"]).toHaveLength(292);
  expect(probes).toEqual({
    "acme/api": {
      latest: {
        at: at(691).toISOString(),
        results: [null, { status: 401, headers: {} }, { status: 200, headers: {} }],
      },
      asked: 5,
      answered: 4,
    },
  });
});

test("the real requests of the last 24 hours count for each provider while their switch is on", async () => {
  /** The hours since midnight, whether the model answered, and how long it took. */
  const sent: [string, number, 0 | 1 | null, number | null][] = [
    ["acme", -13, 0, null],
    ["acme", -12, 1, 400],
    ["acme", 9, 0, 30],
    ["acme", 10, 1, 812],
    ["acme", 11, null, 50],
    ["other", 10, 1, 400],
    ["other", 11, 0, 30],
    ["silent", 11, 1, 400],
  ];
  const insert = DB.prepare(
    "INSERT INTO real_requests (provider, hour, model, sent_at, answered, answered_ms) VALUES (?, ?, 'model', ?, ?, ?)",
  );
  await DB.batch(
    sent.map(([provider, hour, ...answer]) =>
      insert.bind(
        provider,
        at(hour * 60).toISOString(),
        at(hour * 60 + 9).toISOString(),
        ...answer,
      ),
    ),
  );
  expect((await data()).requests).toEqual({});
  await setting("real-requests", true);
  expect((await data()).requests).toEqual({
    acme: { at: "2026-12-27T10:09:00.000Z", ms: 812, asked: 3, answered: 2 },
    other: { at: "2026-12-27T11:09:00.000Z", ms: null, asked: 2, answered: 1 },
  });
});

test("the incidents of the last 31 days are there, and when each reference last had one", async () => {
  const incident = (reference: string, from: number, to: number | null) =>
    DB.prepare(
      "INSERT INTO incidents (reference, opened_at, worst, closed_at) VALUES (?, ?, 'Degraded', ?)",
    ).bind(reference, at(from).toISOString(), to === null ? null : at(to).toISOString());
  await DB.batch([
    incident("acme", -40 * DAY, null),
    incident("other", -40 * DAY, 690 - 31 * DAY),
    incident("cloud", -40 * DAY, 695 - 31 * DAY),
    incident("acme/api", -2 * DAY, -DAY),
    incident("acme/api", -4 * DAY, -3 * DAY),
  ]);
  const { incidents, ended } = await data();
  expect(incidents.map(({ reference, closedAt }) => [reference, closedAt])).toEqual([
    ["acme/api", at(-DAY).toISOString()],
    ["acme/api", at(-3 * DAY).toISOString()],
    ["acme", null],
    ["cloud", at(695 - 31 * DAY).toISOString()],
  ]);
  expect(incidents[0]).toEqual({
    reference: "acme/api",
    openedAt: at(-2 * DAY).toISOString(),
    closedAt: at(-DAY).toISOString(),
    worst: "Degraded",
  });
  expect(ended).toEqual({
    "acme/api": at(-DAY).toISOString(),
    cloud: at(695 - 31 * DAY).toISOString(),
    other: at(690 - 31 * DAY).toISOString(),
  });
});

test("the last cascade is there however long ago it was, whether polled or imported", async () => {
  const time = (day: number, minute: number) => at(day * DAY + minute).toISOString();
  const incident = (reference: string, day: number, minute: number) => ({
    reference,
    openedAt: time(day, minute),
    closedAt: time(day, 30),
    worst: "Degraded",
  });
  /** Trouble at Cloudflare, and ten minutes later at a provider that depends on it. */
  const add = (source: "board" | "import", day: number, provider: string, product: string) =>
    DB.batch(
      [
        incident("cloudflare", day, 0),
        incident("cloudflare/network", day, 0),
        incident(provider, day, 10),
        incident(`${provider}/${product}`, day, 10),
      ].map(({ reference, openedAt, closedAt, worst }) =>
        DB.prepare(
          `INSERT INTO incidents (reference, opened_at, closed_at, worst, source)
           VALUES (?, ?, ?, ?, ?)`,
        ).bind(reference, openedAt, closedAt, worst, source),
      ),
    );
  const last = async () => (await pageData(DB, SEED_CATALOG, NOW)).cascade;

  expect(await last()).toBeUndefined();
  await add("import", -400, "openai", "chatgpt");
  expect(await last()).toEqual({
    platform: incident("cloudflare", -400, 0),
    providers: [incident("openai", -400, 10)],
  });
  await add("board", -40, "spacexsi", "grok");
  expect(await last()).toEqual({
    platform: incident("cloudflare", -40, 0),
    providers: [incident("spacexsi", -40, 10)],
  });
});
