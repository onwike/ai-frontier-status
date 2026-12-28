import { describe, expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { incidentsOf } from "../../src/pages/incidents.ts";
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
const list = (incidents: Incident[], references = PRODUCTS, notices: PageData["notices"] = {}) =>
  incidentsOf(sample({ more: { incidents, notices } }), references, READER);

test("an incident says who had it, when, and for how long", () => {
  const closed = incident("openai/api", "2026-12-15T18:14:00.000Z", "2026-12-15T18:40:00.000Z");
  expect(list([closed])).toEqual([
    {
      id: "openai-api-202612151814",
      worst: "Degraded",
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
      title: "Degraded performance",
      who: "API",
      when: "Dec 15, 1:14 PM to 1:40 PM",
      length: "26 min",
      notices: [],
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

describe("what the status page wrote", () => {
  const step = (at: string, text: string) => ({ at, text });
  const NOTICES = {
    one: {
      title: "Slow API responses",
      steps: [
        step("2026-12-15T18:12:00.000Z", "Investigating."),
        step("2026-12-16T05:01:00.000Z", "Resolved."),
      ],
    },
    two: { title: "Failed sign-ins", steps: [step("2026-12-15T19:00:00.000Z", "Investigating.")] },
  };
  const told = (reference: string, title: string, notices: string[]): Incident => ({
    ...incident(reference, "2026-12-15T18:14:00.000Z", "2026-12-16T05:00:00.000Z"),
    told: { title, notices },
  });

  test("gives an incident its title and its updates, with the date of any other day", () => {
    const one = told("openai/api", "Slow API responses", ["one"]);
    expect(list([one], PRODUCTS, NOTICES)).toMatchObject([
      {
        title: "Slow API responses",
        when: "Dec 15, 1:14 PM to Dec 16, 12:00 AM",
        notices: [
          {
            title: "Slow API responses",
            steps: [
              { time: "1:12 PM", text: "Investigating." },
              { time: "Dec 16, 12:01 AM", text: "Resolved." },
            ],
          },
        ],
      },
    ]);
  });

  test("keeps the notices of an incident that has several in their order", () => {
    const [entry] = list(
      [told("openai/api", "Failed sign-ins", ["one", "two"])],
      PRODUCTS,
      NOTICES,
    );
    expect(entry?.title).toBe("Failed sign-ins");
    expect(entry?.notices.map(({ title }) => title)).toEqual([
      "Slow API responses",
      "Failed sign-ins",
    ]);
  });

  test("leaves out a notice without updates", () => {
    const silent = { title: "Late answers", steps: [] };
    const [entry, only] = list(
      [
        told("openai/chatgpt", "Late answers", ["silent", "one"]),
        told("openai/api", "Late answers", ["silent"]),
      ],
      PRODUCTS,
      { ...NOTICES, silent },
    );
    expect(entry?.notices.map(({ title }) => title)).toEqual(["Slow API responses"]);
    expect(only).toMatchObject({ title: "Late answers", who: "API", notices: [] });
  });

  test("leaves the state as the title when it has none", () => {
    expect(list([told("openai/api", "", ["one"])], PRODUCTS, NOTICES)[0]?.title).toBe(
      "Degraded performance",
    );
  });

  test("keeps products apart that it tells different things about", () => {
    const apart = [
      told("openai/chatgpt", "Failed sign-ins", ["two"]),
      told("openai/api", "Slow API responses", ["one"]),
    ];
    expect(list(apart, PRODUCTS, NOTICES).map(({ id, who }) => [id, who])).toEqual([
      ["openai-chatgpt-202612151814", "ChatGPT"],
      ["openai-api-202612151814", "API"],
    ]);
    const same = apart.map((one) => ({ ...one, told: { title: "Both", notices: ["one"] } }));
    expect(list(same, PRODUCTS, NOTICES).map(({ who }) => who)).toEqual(["ChatGPT and API"]);
  });
});

test("the list goes back to the midnight before the first of the 30 days", () => {
  const ended = (closedAt: string) =>
    list([incident("openai/api", "2026-10-01T00:00:00Z", closedAt)]);
  expect(ended("2026-11-18T05:00:00.000Z")).toEqual([]);
  expect(ended("2026-11-18T05:01:00.000Z")).toHaveLength(1);
});
