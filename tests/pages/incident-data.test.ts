import { expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { incidentData } from "../../src/pages/incident-data.ts";
import { sample } from "./sample.ts";

type Incident = PageData["incidents"][number];
const incident = (reference: string, more: Partial<Incident> = {}): Incident => ({
  reference,
  openedAt: "2026-12-15T18:14:00.000Z",
  closedAt: "2026-12-15T18:40:00.000Z",
  worst: "Degraded",
  ...more,
});
const dataOf = (incidents: Incident[]) => incidentData(sample({ more: { incidents } }));

test("an incident that is over has its times, its worst state and its length", () => {
  expect(dataOf([incident("openai/api")])).toEqual({
    polled_at: "2026-12-17T18:30:39.000Z",
    open_count: 0,
    recent_count: 1,
    open: [],
    recent: [
      {
        entity_id: "product:openai/api",
        kind: "product",
        name: "OpenAI / API",
        title: null,
        peak_status: "degraded",
        started_at: "2026-12-15T18:14:00.000Z",
        ended_at: "2026-12-15T18:40:00.000Z",
        duration_ms: 1_560_000,
      },
    ],
  });
});

test("an open one has no end, and carries the title that its status page gave it", () => {
  const told = { title: "Slow API responses", notices: [] };
  const { open, open_count, recent } = dataOf([
    incident("openai/api", { closedAt: null, worst: "Down", told }),
  ]);
  expect([open_count, recent]).toEqual([1, []]);
  expect(open).toMatchObject([
    { title: "Slow API responses", peak_status: "down", ended_at: null, duration_ms: null },
  ]);
});

test("providers, platforms and their parts have names too, in the order of the page data", () => {
  const { recent } = dataOf(["aws/us-east-1", "aws", "openai"].map((one) => incident(one)));
  expect(recent.map(({ entity_id, kind, name }) => [entity_id, kind, name])).toEqual([
    ["platform:aws/us-east-1", "platform", "AWS / US East (N. Virginia)"],
    ["platform:aws", "platform", "AWS"],
    ["provider:openai", "provider", "OpenAI"],
  ]);
});

test("what the catalog no longer holds stays out", () => {
  expect(dataOf([incident("openai/sora")])).toMatchObject({ recent_count: 0, recent: [] });
});
