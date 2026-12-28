import { describe, expect, test } from "vitest";
import { noData } from "../../src/pages/data.ts";
import { historyChart, RANGES, type Range } from "../../src/pages/history-chart.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { at, READER, sample } from "./sample.ts";

const QUIET = sample();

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
  const [chosen, ...others] = ranges.filter(({ current }) => current);
  expect([chosen?.range, others]).toEqual([range, []]);
  expect(full.label).toBe(
    `Availability across all providers, last ${String(chosen?.label)}: 100.00% throughout.`,
  );
});

test.each([
  ["24h", 49, "last 24 hours in 30-minute steps"],
  ["7d", 43, "last 7 days in four-hour steps"],
  ["30d", 31, "last 30 days in one-day steps"],
  ["1y", 53, "last 12 months in one-week steps"],
] as const)("on a narrow screen the last %s has %i bars and says so", (range, count, span) => {
  const { narrow } = historyChart(QUIET, READER, range);
  expect(narrow.bars).toHaveLength(count);
  expect(narrow.bars.at(-1)).toMatchObject({ share: 1, time: "Dec 17, 2026, 1:31 PM" });
  expect(narrow.label).toBe(`Availability across all providers, ${span}: 100.00% throughout.`);
});

test.each([
  ["24h", "2:00 AM", "Dec 17, 2026, 2:00 AM"],
  ["7d", "Mon 5 AM", "Dec 14, 2026, 5:00 AM"],
  ["30d", "Dec 3", "Dec 3, 2026, 7:00 AM"],
  ["1y", "Jun 2026", "Jun 24, 2026, 8:00 PM"],
] as const)("the middle label of a narrow %s chart names the middle bar", (range, label, time) => {
  const { ticks, bars } = historyChart(QUIET, READER, range).narrow;
  expect(ticks[2]).toBe(label);
  expect(bars[(bars.length - 1) / 2]?.time).toBe(time);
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

  test.each([
    ["7d", ["Operational 100.00%", "Down 96.87%", "Down 87.50%"]],
    ["30d", ["Operational 100.00%", "Operational 100.00%", "Down 98.52%"]],
    ["1y", ["Operational 100.00%", "Operational 100.00%", "Down 99.47%"]],
  ] as const)("shows in the longer bars of %s with its share of them", (range, last) => {
    const { bars } = historyChart(data, READER, range).full;
    expect(bars.slice(-3).map(({ state, value }) => `${String(state)} ${value}`)).toEqual(last);
  });

  test("gives the axis two decimals where it is small", () => {
    expect(historyChart(data, READER, "30d").full.axis).toEqual([
      "100.00%",
      "99.33%",
      "98.67%",
      "98.00%",
    ]);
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

  test("ends with the same bars and latest value at every width when no newer reading comes", () => {
    const earlier = sample({ trouble: { "openai/chatgpt": ["Down", at(13, 10)] } }, at(13, 10));
    const { full, narrow } = historyChart(earlier, READER, "24h");
    expect(full.bars.slice(-3).map(({ value }) => value)).toEqual(["95.83%", "87.50%", "No data"]);
    expect(narrow.bars.slice(-2)).toEqual(full.bars.slice(-2));
    for (const { label } of [full, narrow]) expect(label).toMatch(/, latest 87\.50%\.$/);
  });
});

test("the hour in progress reads the same under 24 hours and under 7 days", () => {
  const reader = { ...READER, now: at(8, 6) };
  const data = sample({ trouble: { "anthropic/claude-api": ["Down", at(8, 5)] } }, reader.now);
  const last = (range: Range) => historyChart(data, reader, range).full.bars.at(-1);
  expect(last("7d")).toMatchObject({ state: "Down", value: "97.91%" });
  expect(last("7d")).toEqual(last("24h"));
});

test.each([
  ["7d", at(12, 55, 40), at(13, 0, 20)],
  ["30d", at(6, 55, 40), at(7, 0, 20)],
  ["1y", at(18, 55, 40), at(19, 0, 20)],
] as const)("a new bar of %s goes on from the last reading", (range, published, now) => {
  const { bars } = historyChart(sample({}, published), { ...READER, now }, range).full;
  expect(bars.slice(-2).map(({ value }) => value)).toEqual(["100.00%", "100.00%"]);
});

describe("while the record is younger than the range", () => {
  const from = (start: Date, data = QUIET) => ({
    ...data,
    hours: Object.fromEntries(
      Object.entries(data.hours).map(([reference, runs]) => [
        reference,
        runs.flatMap((run) => {
          const end = Date.parse(run.from) + run.hours * 3_600_000;
          const first = Math.max(Date.parse(run.from), start.getTime());
          const hours = (end - first) / 3_600_000;
          return hours > 0 ? [{ ...run, from: new Date(first).toISOString(), hours }] : [];
        }),
      ]),
    ),
    days: data.days.filter((day) => Date.parse(day.from) >= start.getTime()),
  });

  test.each([
    ["7d", "Dec 15, 1:00 AM"],
    ["30d", "Dec 15"],
    ["1y", "Dec 15"],
  ] as const)("both names of %s say since when nothing has gone wrong", (range, since) => {
    const { full, narrow } = historyChart(from(at(-48)), READER, range);
    for (const { label } of [full, narrow]) {
      expect(label.split(": ").at(-1)).toBe(`100.00% since ${since}.`);
    }
  });

  test("the name still gives the lowest and the latest value after trouble", () => {
    const trouble = sample({ trouble: { "openai/chatgpt": ["Down", at(12, 45)] } });
    const { label } = historyChart(from(at(-48), trouble), READER, "30d").full;
    expect(label).toMatch(/: lowest 98\.52% at Dec 17, 2026, 1:31 PM, latest 98\.52%\.$/);
  });
});

test("a bar without a reading says so and doesn't count as the lowest", () => {
  const short = { ...QUIET, hours: {}, days: QUIET.days.slice(-1) };
  const { bars, label } = historyChart(short, READER, "1y").full;
  expect(bars.map(({ value }) => value).slice(-3)).toEqual(["No data", "100.00%", "100.00%"]);
  expect(bars[0]).toMatchObject({ share: null, state: null });
  expect(label).toMatch(/: 100\.00% since Dec 16\.$/);
  const empty = historyChart(noData(SEED_CATALOG, READER.now), READER, "1y").full;
  expect(empty.label).toMatch(/: no data\.$/);
});

test("neither name says throughout after an hour without a reading, even if a wide bar hides it", () => {
  // Nobody could read a status page from 5 to 6 AM.
  const hours = Object.fromEntries(
    Object.entries(QUIET.hours).map(([reference, runs]) => [
      reference,
      runs.flatMap((run) => [
        { ...run, hours: run.hours - 8 },
        { ...run, hours: 7, from: at(6).toISOString() },
      ]),
    ]),
  );
  const { full, narrow } = historyChart({ ...QUIET, hours }, READER, "7d");
  expect(full.bars.filter(({ share }) => share === null)).toHaveLength(1);
  expect(narrow.bars.filter(({ share }) => share === null)).toEqual([]);
  for (const { label } of [full, narrow]) {
    expect(label).toMatch(/: lowest 100\.00% at Dec 10, 2026, .+, latest 100\.00%\.$/);
  }
});

test("the latest value is that of the last bar with a reading", () => {
  const data = sample({ trouble: { "openai/chatgpt": ["Down", at(13)] } });
  const { bars, label } = historyChart(data, { ...READER, now: at(14, 20) }, "7d").full;
  expect(bars.map(({ value }) => value).slice(-3)).toEqual(["100.00%", "87.50%", "No data"]);
  expect(label).toMatch(/: lowest 87\.50% at Dec 17, 2026, 2:00 PM, latest 87\.50%\.$/);
});
