import { describe, expect, test } from "vitest";
import { feedsOf } from "../../src/collector/gather.ts";
import { poll } from "../../src/collector/poll.ts";
import { lastReadings } from "../../src/collector/store.ts";
import type { Catalog } from "../../src/domain/catalog.ts";
import workos from "../fixtures/feeds/statuspage/workos-all-clear.json?raw";
import { DB, rows, SNAPSHOTS } from "./database.ts";

const URL = "https://status.example.com/summary.json";
const [component] = (JSON.parse(workos) as { components: { id: string; name: string }[] })
  .components;
if (component === undefined) throw new Error("The saved response lists no component.");
const { id, name } = component;

const CATALOG: Catalog = {
  pages: {
    page: {
      url: "https://status.example.com/",
      namedBy: { url: "https://example.com/", checked: "2026-12-27" },
      feeds: [{ format: "statuspage", url: URL }],
    },
  },
  providers: [
    {
      id: "acme",
      name: "Acme",
      code: "AC",
      drawn: "api",
      products: [
        {
          id: "api",
          name: "API",
          kind: "Consumer app",
          page: "page",
          components: [{ id, name, carries: "whole" }],
          dependsOn: [],
        },
      ],
    },
  ],
  platforms: [],
};

/** The saved response with the product's component in the given state, or without it. */
const saying = (status: string | null): string => {
  const feed = JSON.parse(workos) as { components: { id: string; status: string }[] };
  const components = feed.components.flatMap((component) => {
    if (component.id !== id) return [component];
    return status === null ? [] : [{ ...component, status }];
  });
  return JSON.stringify({ ...feed, components });
};
const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 7, minute));
const respond =
  (body: string, status = 200) =>
  () =>
    Promise.resolve(new Response(body, { status }));
const run = (minute: number, fetch: () => Promise<Response>, now = at(minute)) =>
  poll({ db: DB, snapshots: SNAPSHOTS }, CATALOG, at(minute), { fetch, now: () => now });
const incidents = () =>
  rows("SELECT * FROM incidents WHERE reference = 'acme/api' ORDER BY opened_at");

test("a poll writes one entry for each feed and marks itself as finished", async () => {
  await run(0, respond(workos));
  expect(await rows("SELECT url, outcome FROM gathers")).toEqual(
    feedsOf(CATALOG).map(({ url }) => ({ url, outcome: "read" })),
  );
  expect(await rows("SELECT finished_at FROM polls")).toEqual([
    { finished_at: at(0).toISOString() },
  ]);
});

test("a poll notes how long every source was fresh since the poll before", async () => {
  await run(0, respond(workos));
  await run(5, respond("", 500));
  await run(30, respond(workos));
  expect(await rows("SELECT fresh_ms FROM polls ORDER BY scheduled_at")).toEqual([
    { fresh_ms: null },
    { fresh_ms: 5 * 60_000 },
    { fresh_ms: 10 * 60_000 },
  ]);
});

test("a second run for the same scheduled time changes nothing", async () => {
  await run(0, respond(saying("major_outage")));
  await run(0, respond(workos));
  expect(await rows("SELECT * FROM polls")).toHaveLength(1);
  expect(await rows("SELECT * FROM gathers")).toHaveLength(1);
  expect(await incidents()).toMatchObject([{ worst: "Down", closed_at: null }]);
});

test("a malformed answer with status 200 is recorded and the last good reading stays", async () => {
  await run(0, respond(workos));
  await run(5, respond("<html></html>"));
  expect(await rows("SELECT outcome FROM gathers ORDER BY scheduled_at")).toEqual([
    { outcome: "read" },
    { outcome: "malformed" },
  ]);
  expect((await lastReadings(DB)).get(URL)?.readAt).toEqual(at(0));
});

test("a poll records the state of the product and of its provider", async () => {
  await run(0, respond(saying("major_outage")));
  await run(5, respond(workos));
  expect(await rows("SELECT * FROM states ORDER BY scheduled_at, reference")).toEqual(
    [
      { reference: "acme", scheduled_at: at(0), state: "Down" },
      { reference: "acme/api", scheduled_at: at(0), state: "Down" },
      { reference: "acme", scheduled_at: at(5), state: "Operational" },
      { reference: "acme/api", scheduled_at: at(5), state: "Operational" },
    ].map((row) => ({ ...row, scheduled_at: row.scheduled_at.toISOString() })),
  );
  expect(await rows("SELECT worst, closed_at FROM incidents WHERE reference = 'acme'")).toEqual([
    { worst: "Down", closed_at: at(5).toISOString() },
  ]);
});

test("a poll brings the figures of the product and of its provider up to date", async () => {
  await run(0, respond(saying("major_outage")));
  await run(5, respond(workos));
  const figures = { normal_ms: 15 * 60_000, down_ms: 5 * 60_000, known_ms: 20 * 60_000 };
  for (const table of ["hours", "days"]) {
    expect(await rows(`SELECT reference, normal_ms, down_ms, known_ms FROM ${table}`)).toEqual([
      { reference: "acme", ...figures },
      { reference: "acme/api", ...figures },
    ]);
  }
});

test("a poll reads what the status pages wrote even while its snapshot can't be saved", async () => {
  const history = {
    format: "statuspage",
    url: "https://status.example.com/incidents.json",
  } as const;
  const pages = Object.fromEntries(
    Object.entries(CATALOG.pages).map(([key, page]) => [key, { ...page, history }]),
  );
  const snapshots = { put: () => Promise.reject(new Error("The bucket is away.")) };
  const polled = poll(
    { db: DB, snapshots: snapshots as unknown as R2Bucket },
    { ...CATALOG, pages },
    at(0),
    {
      fetch: (url) => respond(url === history.url ? '{"incidents":[]}' : workos)(),
      now: () => at(0),
    },
  );
  await expect(polled).rejects.toThrow("The bucket is away.");
  expect(await rows("SELECT page, read_at FROM histories")).toEqual([
    { page: "page", read_at: at(0).toISOString() },
  ]);
});

describe("incidents", () => {
  test("one opens with trouble, keeps its worst state and closes once it's over", async () => {
    await run(0, respond(saying("degraded_performance")));
    await run(5, respond(saying("major_outage")));
    await run(10, respond(saying("degraded_performance")));
    await run(15, respond(workos));
    expect(await incidents()).toEqual([
      {
        reference: "acme/api",
        opened_at: at(0).toISOString(),
        worst: "Down",
        closed_at: at(15).toISOString(),
        source: "board",
      },
    ]);
  });

  test("trouble that comes back opens a new one", async () => {
    await run(0, respond(saying("major_outage")));
    await run(5, respond(workos));
    await run(10, respond(saying("major_outage")));
    expect(await incidents()).toHaveLength(2);
  });

  test("a slow run that overlaps the next one opens no second incident", async () => {
    const slowAnswer = Promise.withResolvers<Response>();
    const slow = run(0, () => slowAnswer.promise, at(6));
    await run(5, respond(saying("major_outage")));
    slowAnswer.resolve(new Response(saying("major_outage")));
    await slow;
    expect(await incidents()).toMatchObject([{ opened_at: at(5).toISOString(), closed_at: null }]);
  });

  test.each([
    ["opens nothing that a later run found over", workos, "major_outage", []],
    ["closes nothing that a later run found", saying("major_outage"), "operational", [null]],
  ])("a slow run %s, even with a newer answer", async (_, later, late, closed) => {
    const slowAnswer = Promise.withResolvers<Response>();
    const slow = run(0, () => slowAnswer.promise, at(6));
    await run(5, respond(later));
    slowAnswer.resolve(new Response(saying(late)));
    await slow;
    const found = (await incidents()) as { closed_at: string | null }[];
    expect(found.map(({ closed_at }) => closed_at)).toEqual(closed);
  });

  test("a slow run whose catalog lacks the product ends no incident of a later run", async () => {
    const slowAnswer = Promise.withResolvers<Response>();
    const options = { fetch: () => slowAnswer.promise, now: () => at(6) };
    const without = { ...CATALOG, providers: [] };
    const slow = poll({ db: DB, snapshots: SNAPSHOTS }, without, at(0), options);
    await run(5, respond(saying("major_outage")));
    slowAnswer.resolve(new Response(workos));
    await slow;
    expect(await incidents()).toMatchObject([{ closed_at: null }]);
  });

  test("a slow run with an older answer changes nothing", async () => {
    await run(0, respond(saying("major_outage")));
    const slowAnswer = Promise.withResolvers<Response>();
    const slow = run(5, () => slowAnswer.promise, at(9));
    await run(10, respond(workos));
    slowAnswer.resolve(new Response(saying("major_outage")));
    await slow;
    expect(await incidents()).toMatchObject([{ closed_at: at(10).toISOString() }]);
  });

  test("one stays open while the state of its product is unknown", async () => {
    await run(0, respond(saying("major_outage")));
    await run(20, respond("", 503));
    expect(await rows("SELECT state FROM states ORDER BY scheduled_at DESC LIMIT 1")).toEqual([
      { state: "Unknown" },
    ]);
    await run(25, respond(saying("major_outage")));
    expect(await incidents()).toMatchObject([{ opened_at: at(0).toISOString(), closed_at: null }]);
  });

  test("one ends once its page no longer lists the product", async () => {
    await run(0, respond(saying("major_outage")));
    await run(5, respond(saying(null)));
    await run(10, respond(saying(null)));
    expect(await rows("SELECT reference, closed_at FROM incidents ORDER BY reference")).toEqual([
      { reference: "acme", closed_at: at(5).toISOString() },
      { reference: "acme/api", closed_at: at(5).toISOString() },
    ]);
  });

  test("one ends once the catalog no longer has its product", async () => {
    await run(0, respond(saying("major_outage")));
    const without = { ...CATALOG, providers: [] };
    const options = { fetch: respond(workos), now: () => at(5) };
    await poll({ db: DB, snapshots: SNAPSHOTS }, without, at(5), options);
    expect(await incidents()).toMatchObject([{ closed_at: at(5).toISOString() }]);
  });
});
