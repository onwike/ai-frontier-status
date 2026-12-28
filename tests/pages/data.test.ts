import { expect, test } from "vitest";
import { boardAt, historyOf, type PageData } from "../../src/pages/data.ts";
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
    hours: {},
    days: [],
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
