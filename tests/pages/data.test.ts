import { expect, test } from "vitest";
import { postures } from "../../src/domain/posture.ts";
import { boardAt, historyOf, summariesAt, type PageData } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture } from "../domain/feeds/captures.ts";
import { FEED, NOW, pollsWith } from "../domain/polls.ts";

const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const POLLS = pollsWith({ [FEED.claude]: capture("statuspage/claude-outage.json") });

/** The page data as it comes out of storage: as JSON. */
function stored(more: Partial<PageData> = {}): PageData {
  const readings = [...POLLS].map(([url, { readAt, reading }]) => [
    url,
    { readAt, states: [...reading.states], unnamed: reading.unnamed },
  ]);
  const data = {
    catalog: SEED_CATALOG,
    polledAt: NOW,
    readings: Object.fromEntries(readings) as unknown,
    summaries: {},
    slots: { since: later(-24 * 60 - 15), states: {}, responses: {} },
    probes: {},
    hours: [],
    days: [],
    months: {},
    incidents: [],
    ended: {},
    ...more,
  };
  return JSON.parse(JSON.stringify(data)) as PageData;
}

test("the board reads the same from the data as from the readings themselves", () => {
  const { providers, products } = boardAt(stored(), NOW);
  expect(providers.get("anthropic")).toBe("Down");
  expect(providers.get("openai")).toBe("Operational");
  expect(products.get("meta/muse")?.state).toBe("Not listed");
});

test("without a new poll, every state turns Unknown and every probe result goes", () => {
  const latest = { at: NOW.toISOString(), results: [{ status: 200, headers: {} }] };
  const data = stored({ probes: { "openai/api": { latest, asked: 1, answered: 1 } } });
  expect(boardAt(data, later(15)).products.get("openai/api")?.probe).toBe("Reachability");
  const { providers, products } = boardAt(data, later(16));
  expect(new Set(providers.values())).toEqual(new Set(["Unknown"]));
  expect(products.get("openai/api")?.probe).toBeNull();
});

test("a summary shows only while the states are those it was written for", () => {
  const now = postures(SEED_CATALOG, POLLS, NOW);
  const earlier = postures(SEED_CATALOG, pollsWith(), NOW);
  const written = (map: typeof now, subject: string) => ({
    posture: JSON.stringify(map.get(subject)),
    text: `About ${subject}.`,
  });
  const data = stored({
    summaries: {
      board: written(now, "board"),
      anthropic: written(earlier, "anthropic"),
      openai: written(now, "openai"),
      gone: { posture: "", text: "About a provider that left." },
    },
  });
  expect(Object.fromEntries(summariesAt(data, NOW))).toEqual({
    board: "About board.",
    openai: "About openai.",
  });
  expect(summariesAt(data, later(16)).size).toBe(0);
});

test("each letter of the last day reads back as the state at its poll", () => {
  const since = later(-24 * 60 - 15);
  const slots = { since: since.toISOString(), states: { openai: "od-xun" }, responses: {} };
  const minutes = (count: number) => new Date(since.getTime() + count * 60_000);
  expect(historyOf(stored({ slots }), "openai")).toEqual([
    { state: "Operational", readAt: minutes(0) },
    { state: "Degraded", readAt: minutes(5) },
    { state: "Down", readAt: minutes(15) },
    { state: "Unknown", readAt: minutes(20) },
    { state: "Not listed", readAt: minutes(25) },
  ]);
  expect(historyOf(stored({ slots }), "other")).toEqual([]);
});
