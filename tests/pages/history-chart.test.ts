import { describe, expect, test } from "vitest";
import { historyChart, RANGES } from "../../src/pages/history-chart.ts";
import { at, READER, sample } from "./sample.ts";

const QUIET = sample();
const HOUR = 3_600_000;

test.each([
  ["24h", 96, ["2:00 PM", "8:00 PM", "2:00 AM", "8:00 AM", "1:31 PM"]],
  ["7d", 168, ["Thu 3 PM", "Sat 9 AM", "Mon 3 AM", "Tue 9 PM", "Thu 1 PM"]],
  ["30d", 60, ["Nov 18", "Nov 25", "Dec 3", "Dec 10", "Dec 17"]],
  ["1y", 365, ["Dec 2025", "Mar 2026", "Jun 2026", "Sep 2026", "Dec 2026"]],
] as const)("the last %s has %i bars", (range, count, ticks) => {
  const { ranges, full } = historyChart(QUIET, READER, range);
  expect(full.bars).toHaveLength(count);
  expect(new Set(full.bars.map(({ value }) => value))).toEqual(new Set(["100.00%"]));
  expect(full.bars.at(-1)?.time).toBe("Dec 17, 2026, 1:31 PM");
  expect(full.ticks).toEqual(ticks);
  expect(ranges.filter(({ current }) => current).map((one) => one.range)).toEqual([range]);
  expect(full.label).toMatch(/^Availability across all providers, last .+: 100\.00% throughout\.$/);
});

test.each([
  ["24h", 49, "last 24 hours in 30-minute steps"],
  ["7d", 43, "last 7 days in four-hour steps"],
  ["30d", 31, "last 30 days in one-day steps"],
  ["1y", 53, "last year in one-week steps"],
] as const)("on a narrow screen the last %s has %i bars and says so", (range, count, span) => {
  const { narrow } = historyChart(QUIET, READER, range);
  expect(narrow.bars).toHaveLength(count);
  expect(narrow.bars.at(-1)).toMatchObject({ share: 1, time: "Dec 17, 2026, 1:31 PM" });
  expect(narrow.label).toBe(`Availability across all providers, ${span}: 100.00% throughout.`);
});

test("the ranges go by the names that the page gives them", () => {
  const { ranges } = historyChart(QUIET, READER, "24h");
  expect(ranges.map(({ range }) => range)).toEqual(RANGES);
  expect(ranges.map(({ label }) => label)).toEqual(["24 hours", "7 days", "30 days", "12 months"]);
});

describe("trouble at one of eight providers", () => {
  const data = sample({ trouble: { "openai/chatgpt": ["Down", at(12, 45)] } });

  test("shows in the bars of the day", () => {
    const { bars, floor, axis, label } = historyChart(data, READER, "24h").full;
    expect(bars.slice(-4).map(({ state, value }) => `${String(state)} ${value}`)).toEqual([
      "Down 87.50%",
      "Down 87.50%",
      "Down 87.50%",
      "Down 87.50%",
    ]);
    expect(floor).toBe(86);
    expect(axis).toEqual(["100%", "95%", "91%", "86%"]);
    expect(label).toBe(
      "Availability across all providers, last 24 hours: lowest 87.50% at Dec 17, 2026, 1:00 PM, latest 87.50%.",
    );
  });

  test("shows in the bars of the longer ranges once they hold it", () => {
    const hours = data.hours.map((hour, index) =>
      index === 700 ? { ...hour, normal: hour.known - HOUR, down: 0 } : hour,
    );
    const week = historyChart({ ...data, hours }, READER, "7d").full;
    expect(week.bars.filter(({ state }) => state === "Degraded")).toHaveLength(1);
    const month = historyChart({ ...data, hours }, READER, "30d").full;
    const [low] = month.bars.filter(({ state }) => state !== "Operational");
    expect(low).toMatchObject({ state: "Degraded", value: "98.95%" });
    expect(month.axis).toEqual(["100.00%", "99.33%", "98.67%", "98.00%"]);
  });

  test("shows in the wider bars of a narrow screen, with its share of them", () => {
    const later = sample({ trouble: { "openai/chatgpt": ["Down", at(13, 15)] } });
    const { full, narrow } = historyChart(later, READER, "24h");
    expect(narrow.bars.slice(-3).map(({ state, value }) => `${String(state)} ${value}`)).toEqual([
      "Operational 100.00%",
      "Down 93.75%",
      "Down 87.50%",
    ]);
    expect(narrow.bars.at(-1)).toEqual(full.bars.at(-1));
  });
});

test("a bar without a reading says so and doesn't count as the lowest", () => {
  const { bars, label } = historyChart({ ...QUIET, days: QUIET.days.slice(-2) }, READER, "1y").full;
  expect(bars.map(({ value }) => value).slice(-3)).toEqual(["No data", "100.00%", "100.00%"]);
  expect(bars[0]).toMatchObject({ share: null, state: null });
  expect(label).toMatch(/last year: 100\.00% throughout\.$/);
  const empty = historyChart({ ...QUIET, days: [] }, READER, "1y").full;
  expect(empty.label).toMatch(/last year: no data\.$/);
});
