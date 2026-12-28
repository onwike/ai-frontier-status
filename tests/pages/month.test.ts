import { describe, expect, test } from "vitest";
import { noData, type PageData } from "../../src/pages/data.ts";
import { incidentsOf } from "../../src/pages/incidents.ts";
import { lastDays, monthOf } from "../../src/pages/month.ts";
import { dateAndTimeOf } from "../../src/pages/time.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { at, READER, sample } from "./sample.ts";

type Incident = PageData["incidents"][number];
const NEW_YORK = "America/New_York";
/** Midnight cuts an hour of the record here. */
const KOLKATA = "Asia/Kolkata";
const HOUR = 3_600_000;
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
  monthOf(sample({ more }, reader.now), "openai", incidents, reader);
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

test("the line counts incidents, and one from midnight to midnight touches the days between", () => {
  const long = incident("2026-12-14T05:00:00.000Z", "2026-12-16T05:00:00.000Z");
  expect(month([long]).text).toBe("Incident on Dec 14 and Dec 15.");
  const morning = incident("2026-12-15T13:00:00.000Z", "2026-12-15T13:30:00.000Z");
  const evening = incident("2026-12-15T23:00:00.000Z", "2026-12-15T23:30:00.000Z");
  expect(month([evening, morning]).text).toBe("Incidents on Dec 15.");
});

/** Whole hours without trouble, from one time to another. */
const calm = (from: Date, to: Date) => ({
  from: from.toISOString(),
  hours: (to.getTime() - from.getTime()) / HOUR,
  normal: HOUR,
  down: 0,
  known: HOUR,
});

test("a day without a reading is blank, also inside an incident", () => {
  // Nobody could read the page from December 12 to December 14.
  const hours = { openai: [calm(at(-30 * 24), at(-5 * 24)), calm(at(-2 * 24), at(13))] };
  const open = incident(at(-6 * 24 + 9).toISOString(), at(-2 * 24 + 9).toISOString());
  const gap = month([open], READER, { hours });
  expect(letters(gap)).toBe(`${"O".repeat(23)}D---DOO`);
  expect(gap.text).toBe("Incident on Dec 11 and Dec 15.");
});

test("blank days between others have their dates in the line, the last ones alone", () => {
  // From December 12 to December 14, then also on December 16.
  const before = [calm(at(-30 * 24), at(-5 * 24)), calm(at(-2 * 24), at(-24))];
  const textFrom = (from: Date) =>
    month([], READER, { hours: { openai: [...before, calm(from, at(13))] } }).text;
  expect(textFrom(at(-24))).toBe("No reading from Dec 12 to Dec 14.");
  expect(textFrom(at(0))).toBe("No reading on Dec 16.");
});

test("a record that began today or ended three days ago speaks for no other day", () => {
  const young = month([], READER, { hours: { openai: [calm(at(11), at(13))] } });
  expect([letters(young), young.text]).toEqual([
    `${"-".repeat(29)}O`,
    "No incidents since Dec 17.",
  ]);
  const later = { ...READER, now: at(3 * 24 + 9) };
  const old = monthOf(sample(), "openai", [], later);
  expect([letters(old), old.text]).toEqual([`${"O".repeat(27)}---`, "No reading since Dec 18."]);
  const none = monthOf(noData(SEED_CATALOG, READER.now), "openai", [], READER);
  expect([letters(none), none.availability, none.text]).toEqual([
    "-".repeat(30),
    "No data",
    "No data",
  ]);
});

test("where midnight cuts an hour, a record that began in it leaves the day before blank", () => {
  // The first reading came at 12:05 AM on December 17.
  const began = { ...calm(at(-11), at(-10)), normal: 25 * 60_000, known: 25 * 60_000 };
  const hours = { openai: [began, calm(at(-10), at(13))] };
  const young = month([], { ...READER, zone: KOLKATA }, { hours });
  expect([letters(young), young.text]).toEqual([
    `${"-".repeat(28)}OO`,
    "No incidents since Dec 17.",
  ]);
});

describe("trouble around midnight is the same to the figure, the line and the list", () => {
  const calmly = ["100.00%", "No incidents in 30 days.", 0] as const;
  test.each([
    [NEW_YORK, "11 PM to 12 AM", at(-29 * 24 - 1), at(-29 * 24), ...calmly],
    [NEW_YORK, "12 to 1 AM", at(-29 * 24), at(-29 * 24 + 1), "99.85%", "Incident on Nov 18.", 1],
    [KOLKATA, "11:30 PM to 12 AM", at(-28 * 24 - 11), at(-28 * 24 - 11, 30), ...calmly],
    [KOLKATA, "12 to 12:30 AM", at(-28 * 24 - 11, 30), at(-28 * 24 - 10), ...calmly],
    [
      KOLKATA,
      "12:15 to 12:45 AM",
      at(-28 * 24 - 11, 45),
      at(-28 * 24 - 10, 15),
      "99.96%",
      "Incident on Nov 19.",
      1,
    ],
    [
      KOLKATA,
      "12 to 12:30 AM a day later",
      at(-27 * 24 - 11, 30),
      at(-27 * 24 - 10),
      "99.92%",
      "Incident on Nov 20.",
      1,
    ],
  ])("in %s from %s", (zone, _, from, to, availability, text, entries) => {
    const hours = Array.from({ length: 31 * 24 }, (__, hour) => {
      const start = at(hour - 30 * 24 - 11);
      const end = new Date(start.getTime() + HOUR);
      const trouble =
        Math.min(end.getTime(), to.getTime()) - Math.max(start.getTime(), from.getTime());
      return { ...calm(start, end), normal: HOUR - Math.max(0, trouble) };
    });
    const incidents = [incident(from.toISOString(), to.toISOString())];
    const data = sample({ more: { hours: { openai: hours }, incidents } });
    const reader = { ...READER, zone };
    expect(monthOf(data, "openai", incidents, reader)).toMatchObject({ availability, text });
    const list = incidentsOf(data, [{ reference: "openai", name: "OpenAI" }], reader);
    expect(list).toHaveLength(entries);
  });
});

test.each([
  ["America/Havana", new Date("2026-11-10T17:00:00.000Z"), "Oct 12, 12:00 AM"],
  ["Atlantic/Azores", new Date("2026-11-11T00:40:00.000Z"), "Oct 12, 12:00 AM"],
  ["Asia/Kathmandu", READER.now, "Nov 19, 12:45 AM"],
])(
  "in %s each date fills one day, and the first one begins with a full hour",
  (zone, now, begin) => {
    const days = lastDays({ now, zone });
    const [first, ...starts] = days.map(({ from }) => dateAndTimeOf(from, { now, zone }));
    expect(first).toBe(begin);
    expect(new Set(starts).size).toBe(29);
    expect(starts.filter((start) => !start.endsWith(", 12:00 AM"))).toEqual([]);
    expect(days.map(({ to }) => to)).toEqual([...days.slice(1).map(({ from }) => from), now]);
  },
);

test.each([
  ["forward", new Date("2026-03-20T16:00:00.000Z"), "2026-03-09T04:30:00.000Z", "Mar 9"],
  ["back", new Date("2026-11-10T17:00:00.000Z"), "2026-11-01T04:30:00.000Z", "Nov 1"],
  ["back", new Date("2026-11-10T17:00:00.000Z"), "2026-11-02T04:30:00.000Z", "Nov 1"],
])("the days stay whole when the clocks go %s", (_, now, opened, day) => {
  const closed = new Date(new Date(opened).getTime() + 60_000).toISOString();
  const { days, text } = month([incident(opened, closed)], { now, zone: NEW_YORK });
  expect(days).toHaveLength(30);
  expect(text).toBe(`Incident on ${day}.`);
});

test("availability counts the share of normal operation", () => {
  const data = sample({ trouble: { "openai/api": ["Down", at(6)] } });
  expect(monthOf(data, "openai/api", [], READER).availability).toBe("98.93%");
});
