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

/** The saved response with the product's component in the given state. */
const saying = (status: string): string => {
  const feed = JSON.parse(workos) as { components: { id: string; status: string }[] };
  const components = feed.components.map((c) => (c.id === id ? { ...c, status } : c));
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

  test("a slow run can't reopen what a later run has closed", async () => {
    await run(0, respond(saying("major_outage")));
    const slowAnswer = Promise.withResolvers<Response>();
    const slow = run(5, () => slowAnswer.promise, at(9));
    await run(10, respond(workos));
    slowAnswer.resolve(new Response(saying("major_outage")));
    await slow;
    expect(await incidents()).toMatchObject([{ closed_at: at(10).toISOString() }]);
  });

  test("a feed that goes quiet leaves an open incident open", async () => {
    await run(0, respond(saying("major_outage")));
    await run(20, respond("", 503));
    expect(await incidents()).toMatchObject([{ closed_at: null }]);
  });
});
