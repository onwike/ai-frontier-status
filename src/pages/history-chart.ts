import { share } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { PageData, Stretch } from "./data.ts";
import {
  DAY_MS,
  HOUR_MS,
  percent,
  quartersOf,
  recordOf,
  stretches,
  together,
  worstIn,
  type Bucket,
  type Span,
} from "./figures.ts";
import { dateOf, fullTimeOf, hourOf, monthOf, sinceOf, timeOf, type Reader } from "./time.ts";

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
  tick: (at: Date, reader: Reader) => string;
  /** How the name of the chart says when its record begins. */
  since: (at: Date, reader: Reader) => string;
  /** How many steps share a bar on a narrow screen, and what such a bar covers. */
  joined: number;
  steps: string;
}

const WORDS: Record<Range, Words> = {
  "24h": { label: "24 hours", tick: timeOf, since: sinceOf, joined: 2, steps: "30-minute" },
  "7d": { label: "7 days", tick: hourOf, since: sinceOf, joined: 4, steps: "four-hour" },
  "30d": { label: "30 days", tick: dateOf, since: dateOf, joined: 2, steps: "one-day" },
  "1y": { label: "12 months", tick: monthOf, since: dateOf, joined: 7, steps: "one-week" },
};

/** The availability of all providers together. */
export function historyChart(data: PageData, reader: Reader, range: Range): HistoryChart {
  const { label, tick, since, joined, steps } = WORDS[range];
  const buckets = bucketsOf(data, reader, range);
  // A wide bar can hide a step without a reading, so the single steps decide for both charts.
  const begun = buckets.findIndex(({ known }) => known > 0);
  const first = buckets[begun];
  const isCalm = buckets.slice(begun).every((bucket) => share(bucket) === 1);
  const calm =
    first && isCalm ? (begun === 0 ? "throughout" : `since ${since(first.to, reader)}`) : null;
  return {
    ranges: RANGES.map((name) => ({
      range: name,
      label: WORDS[name].label,
      current: name === range,
    })),
    full: plotOf(buckets, reader, tick, `last ${label}`, calm),
    narrow: plotOf(join(buckets, joined), reader, tick, `last ${label} in ${steps} steps`, calm),
  };
}

/** Joins neighbours on either side of the latest reading, whose step keeps a bar of its own. */
function join(buckets: readonly Bucket[], size: number): Bucket[] {
  const latest = buckets.findLastIndex(({ known }) => known > 0);
  const groups = Map.groupBy(buckets, (_, index) => {
    const away = (index - latest) / size;
    return away < 0 ? Math.floor(away) : Math.ceil(away);
  });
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
  calm: string | null,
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
      const bucket = buckets[Math.min(buckets.length - 1, Math.floor((step * buckets.length) / 4))];
      return bucket ? tick(bucket.to, reader) : "";
    }),
    label: `Availability across all providers, ${span}: ${summary(calm, lowest, known.at(-1))}`,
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
      return measured(data, stretches(reader, HOUR_MS, 7 * 24));
    case "30d":
      return measured(data, stretches(reader, 12 * HOUR_MS, 60));
    case "1y":
      return measured(data, stretches(reader, DAY_MS, 365), data.days);
  }
}

/** Each step with the figures of all providers together. The data has those of a finished day. */
function measured(
  data: PageData,
  steps: readonly Span[],
  finished: readonly Stretch[] = [],
): Bucket[] {
  const records = data.catalog.providers.map(({ id }) => recordOf(data, id));
  const stored = new Map(finished.map((stretch) => [Date.parse(stretch.from), stretch]));
  return steps.map((step) => ({
    ...(stored.get(step.from.getTime()) ?? together(records.map((record) => record(step)))),
    ...step,
  }));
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
  calm: string | null,
  lowest: { time: string; value: string } | null,
  latest: { value: string } | undefined,
): string {
  if (calm !== null) return `100.00% ${calm}.`;
  if (lowest === null || latest === undefined) return "no data.";
  return `lowest ${lowest.value} at ${lowest.time}, latest ${latest.value}.`;
}
