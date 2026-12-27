import { expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { monthOf } from "../../src/pages/month.ts";
import { at, READER, sample } from "./sample.ts";

type Incident = PageData["incidents"][number];
const NEW_YORK = "America/New_York";
const incident = (
  openedAt: string,
  closedAt: string | null,
  worst: Incident["worst"] = "Degraded",
) => ({
  reference: "openai",
  openedAt,
  closedAt,
  worst,
});
const month = (incidents: Incident[], reader = READER, more: Partial<PageData> = {}) =>
  monthOf(sample({ more: { incidents, ...more } }, reader.now), "openai", reader);
const letters = ({ days }: ReturnType<typeof month>) =>
  days.map((state) => state?.charAt(0) ?? "-").join("");

test("a month without trouble is 30 short marks", () => {
  const quiet = month([]);
  expect(letters(quiet)).toBe("O".repeat(30));
  expect(quiet).toMatchObject({
    availability: "100.00%",
    dates: [],
    text: "No incidents in 30 days.",
  });
});

test("an incident marks every day it touches in the reader's time zone, with the worst of the day", () => {
  // 10 PM on December 14 until 9 AM on December 16, and an outage in between
  const incidents = [
    incident("2026-12-15T03:00:00.000Z", "2026-12-16T14:00:00.000Z"),
    incident("2026-12-15T18:00:00.000Z", "2026-12-15T19:00:00.000Z", "Down"),
  ];
  const here = month(incidents);
  expect(letters(here)).toBe(`${"O".repeat(26)}DDDO`);
  expect(here.days.slice(26, 29)).toEqual(["Degraded", "Down", "Degraded"]);
  expect(here.text).toBe("Incidents on Dec 14, Dec 15 and Dec 16.");
  expect(here.dates).toEqual([{ day: 26, text: "Dec 14" }]);
  const tokyo = month(incidents, { ...READER, zone: "Asia/Tokyo" });
  expect(tokyo.text).toBe("Incidents on Dec 15 and Dec 16.");
});

test("an open incident reaches today, and dates that would touch are left out", () => {
  const several = month([
    incident("2026-12-17T18:15:00.000Z", null),
    incident("2026-12-01T15:00:00.000Z", "2026-12-01T16:00:00.000Z"),
    incident("2026-11-29T15:00:00.000Z", "2026-11-29T16:00:00.000Z"),
  ]);
  expect(several.text).toBe("Incidents on Nov 29, Dec 1 and Dec 17.");
  expect(several.dates.map(({ text }) => text)).toEqual(["Nov 29", "Dec 17"]);
});

test("a day without a reading is blank, and nothing at all is no data", () => {
  const figures = sample().months.openai;
  if (figures === undefined) throw new Error("The sample has no figures for OpenAI.");
  const silent = ["2026-12-10", "2026-12-11"];
  const gap = month([], READER, { months: { openai: { ...figures, silent } } });
  expect(letters(gap)).toBe(`${"O".repeat(22)}--${"O".repeat(6)}`);
  const none = month([], READER, { months: {} });
  expect([letters(none), none.availability, none.text]).toEqual([
    "-".repeat(30),
    "No data",
    "No data",
  ]);
});

test.each([
  ["forward", new Date("2026-03-20T16:00:00.000Z"), "2026-03-09T04:30:00.000Z", "Mar 9"],
  ["back", new Date("2026-11-10T17:00:00.000Z"), "2026-11-01T04:30:00.000Z", "Nov 1"],
  ["back", new Date("2026-11-10T17:00:00.000Z"), "2026-11-02T04:30:00.000Z", "Nov 1"],
])("the days stay whole when the clocks go %s", (_, now, opened, day) => {
  const closed = new Date(new Date(opened).getTime() + 60_000).toISOString();
  const { days, text } = month([incident(opened, closed)], { now, zone: NEW_YORK });
  expect(days).toHaveLength(30);
  expect(text).toBe(`Incidents on ${day}.`);
});

test("availability counts the share of normal operation", () => {
  const data = sample({ trouble: { "openai/api": ["Down", at(6)] } });
  expect(monthOf(data, "openai/api", READER).availability).toBe("98.95%");
});
