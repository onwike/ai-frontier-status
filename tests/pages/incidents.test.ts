import { expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { incidentsOf, lengthOf } from "../../src/pages/incidents.ts";
import { READER, sample } from "./sample.ts";

type Incident = PageData["incidents"][number];
const PRODUCTS = [
  { reference: "openai/chatgpt", name: "ChatGPT" },
  { reference: "openai/api", name: "API" },
];
const incident = (reference: string, openedAt: string, closedAt: string | null): Incident => ({
  reference,
  openedAt,
  closedAt,
  worst: "Degraded",
});
const list = (incidents: Incident[], references = PRODUCTS) =>
  incidentsOf(sample({ more: { incidents } }), references, READER);

test("an incident says who had it, when, and for how long", () => {
  const closed = incident("openai/api", "2026-12-15T18:14:00.000Z", "2026-12-15T18:40:00.000Z");
  expect(list([closed])).toEqual([
    {
      worst: "Degraded",
      title: "Degraded performance",
      who: "API",
      when: "Dec 15, 1:14 PM to 1:40 PM",
      length: "26 min",
    },
  ]);
  expect(list([{ ...closed, worst: "Down" }])[0]?.title).toBe("Outage");
  expect(list([closed], PRODUCTS.slice(1))[0]?.who).toBe("");
});

test("an open incident is ongoing, and one that ends on another day names that day", () => {
  const [open] = list([incident("openai/api", "2026-12-17T18:15:00.000Z", null)]);
  expect(open).toMatchObject({ when: "Dec 17, 1:15 PM", length: "Ongoing, 16 min" });
  const [long] = list([
    incident("openai/api", "2026-12-12T03:30:00.000Z", "2026-12-15T05:30:00.000Z"),
  ]);
  expect(long).toMatchObject({ when: "Dec 11, 10:30 PM to Dec 15, 12:30 AM", length: "3 d 2 h" });
});

test("products that had it together share an entry, and the newest comes first", () => {
  const together = ["openai/chatgpt", "openai/api", "cohere/embed"].map((reference) =>
    incident(reference, "2026-12-10T12:00:00.000Z", "2026-12-10T13:00:00.000Z"),
  );
  const later = incident("openai/api", "2026-12-11T12:00:00.000Z", "2026-12-11T13:00:00.000Z");
  expect(list([...together, later]).map(({ who }) => who)).toEqual(["API", "ChatGPT and API"]);
});

test("an incident leaves the list 30 days after its end", () => {
  const ended = (closedAt: string) =>
    list([incident("openai/api", "2026-10-01T00:00:00Z", closedAt)]);
  expect(ended("2026-11-17T18:31:00.000Z")).toEqual([]);
  expect(ended("2026-11-17T18:32:00.000Z")).toHaveLength(1);
});

test.each([
  [20, "1 min"],
  [26 * 60, "26 min"],
  [60 * 60, "1 h"],
  [200 * 60, "3 h 20 min"],
  [24 * 60 * 60 + 5 * 60, "1 d"],
  [164.6 * 60 * 60, "6 d 20 h"],
])("%d seconds are %s", (seconds, text) => {
  expect(lengthOf(seconds * 1000)).toBe(text);
});
