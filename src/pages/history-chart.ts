import { share, type Measured } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { PageData, Stretch } from "./data.ts";
import {
  DAY_MS,
  HOUR_MS,
  percent,
  quartersOf,
  stretches,
  together,
  worstIn,
  type Bucket,
} from "./figures.ts";
import { dateOf, fullTimeOf, hourOf, monthOf, timeOf, type Reader } from "./time.ts";

export const RANGES = ["24h", "7d", "30d", "1y"] as const;
export type Range = (typeof RANGES)[number];

export interface HistoryChart {
  ranges: readonly { range: Range; label: string; current: boolean }[];
  /** One bar for each step of the range. */
  full: Plot;
  /** Fewer and wider bars, for a narrow screen. */
  narrow: Plot;
}

export interface Plot {
  bars: readonly {
    /** Null without a reading. */
    share: number | null;
    state: ReportedState | null;
    time: string;
    value: string;
  }[];
  /** The percentage at the foot of the chart. Its top is always 100. */
  floor: number;
  /** Four labels from the top down, and five from the left. */
  axis: readonly string[];
  ticks: readonly string[];
  /** What the chart shows, for a screen reader. */
  label: string;
}

interface Words {
  label: string;
  last: string;
  tick: (at: Date, reader: Reader) => string;
  /** How many steps share a bar on a narrow screen, and what such a bar covers. */
  joined: number;
  steps: string;
}

const WORDS: Record<Range, Words> = {
  "24h": { label: "24 hours", last: "24 hours", tick: timeOf, joined: 2, steps: "30-minute" },
  "7d": { label: "7 days", last: "7 days", tick: hourOf, joined: 4, steps: "four-hour" },
  "30d": { label: "30 days", last: "30 days", tick: dateOf, joined: 2, steps: "one-day" },
  "1y": { label: "12 months", last: "year", tick: monthOf, joined: 7, steps: "one-week" },
};

/** The availability of all providers together. */
export function historyChart(data: PageData, reader: Reader, range: Range): HistoryChart {
  const { last, tick, joined, steps } = WORDS[range];
  const buckets = bucketsOf(data, reader, range);
  return {
    ranges: RANGES.map((name) => ({
      range: name,
      label: WORDS[name].label,
      current: name === range,
    })),
    full: plotOf(buckets, reader, tick, `last ${last}`),
    narrow: plotOf(join(buckets, joined), reader, tick, `last ${last} in ${steps} steps`),
  };
}

/** Joins neighbours, counted from the end, so that only the first group can hold fewer. */
function join(buckets: readonly Bucket[], size: number): Bucket[] {
  const missing = Math.ceil(buckets.length / size) * size - buckets.length;
  const groups = Map.groupBy(buckets, (_, index) => Math.floor((index + missing) / size));
  return [...groups.values()].flatMap((group) => {
    const [first, last] = [group[0], group.at(-1)];
    return first && last ? [{ from: first.from, to: last.to, ...together(group) }] : [];
  });
}

function plotOf(
  buckets: readonly Bucket[],
  reader: Reader,
  tick: Words["tick"],
  span: string,
): Plot {
  const bars = buckets.map((bucket) => {
    const available = share(bucket);
    return {
      share: available,
      state: worstIn(bucket),
      time: fullTimeOf(bucket.to, reader),
      value: available === null ? COPY.noData : percent(available),
    };
  });
  const known = bars.flatMap((bar) => (bar.share === null ? [] : [{ ...bar, share: bar.share }]));
  const lowest = known.reduce<(typeof known)[number] | null>(
    (low, bar) => (low !== null && low.share <= bar.share ? low : bar),
    null,
  );
  const floor = floorFor(lowest?.share ?? 1);
  return {
    bars,
    floor,
    axis: axisFrom(floor),
    ticks: [0, 1, 2, 3, 4].map((step) => {
      const bucket = buckets[Math.min(buckets.length - 1, Math.round((step * buckets.length) / 4))];
      return bucket ? tick(bucket.to, reader) : "";
    }),
    label: `Availability across all providers, ${span}: ${summary(lowest, bars.at(-1))}`,
  };
}

function bucketsOf(data: PageData, reader: Reader, range: Range): Bucket[] {
  switch (range) {
    case "24h": {
      const each = data.catalog.providers.map(({ id }) => quartersOf(data, id, reader));
      return stretches(reader, 15 * 60_000, 96).map((stretch, index) => ({
        ...stretch,
        ...together(each.flatMap((quarters) => quarters[index] ?? [])),
      }));
    }
    case "7d":
      return grouped(data.hours, reader, HOUR_MS, 7 * 24);
    case "30d":
      return grouped(data.hours, reader, 12 * HOUR_MS, 60);
    case "1y":
      return grouped(data.days, reader, DAY_MS, 365);
  }
}

function grouped(all: readonly Stretch[], reader: Reader, stepMs: number, count: number): Bucket[] {
  const groups = Map.groupBy(all, ({ from }) => Math.floor(Date.parse(from) / stepMs));
  return stretches(reader, stepMs, count).map((stretch) => {
    const parts: readonly Measured[] = groups.get(stretch.from.getTime() / stepMs) ?? [];
    return { ...stretch, ...together(parts) };
  });
}

/** Leaves some room under the lowest share, and goes down in halves of a percent. */
function floorFor(lowest: number): number {
  const missing = (1 - lowest) * 100;
  return Math.max(0, Math.floor((100 - missing - Math.max(0.5, missing * 0.12)) * 2) / 2);
}

function axisFrom(floor: number): string[] {
  const span = 100 - floor;
  const decimals = span <= 2 ? 2 : span <= 10 ? 1 : 0;
  return [0, 1, 2, 3].map((step) => `${(100 - (span * step) / 3).toFixed(decimals)}%`);
}

function summary(
  lowest: { share: number; time: string; value: string } | null,
  latest: { value: string } | undefined,
): string {
  if (lowest === null || latest === undefined) return "no data.";
  if (lowest.share === 1) return "100.00% throughout.";
  return `lowest ${lowest.value} at ${lowest.time}, latest ${latest.value}.`;
}
