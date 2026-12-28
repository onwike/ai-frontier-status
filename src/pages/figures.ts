import { measure, share, type Measured } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { historyOf, SLOT_MS, type PageData } from "./data.ts";
import type { Reader } from "./time.ts";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
const QUARTER_MS = 15 * MINUTE_MS;
const QUARTERS = DAY_MS / QUARTER_MS;

/** A stretch of time. The one in progress ends now. */
export interface Span {
  from: Date;
  to: Date;
}

/** A stretch of a chart. */
export type Bucket = Span & Measured;

/** Equal stretches in a row. The last one holds the present moment. */
export function stretches({ now }: Pick<Reader, "now">, stepMs: number, count: number): Span[] {
  const end = (Math.floor(now.getTime() / stepMs) + 1) * stepMs;
  return Array.from({ length: count }, (_, index) => {
    const from = end - (count - index) * stepMs;
    return { from: new Date(from), to: new Date(Math.min(from + stepMs, now.getTime())) };
  });
}

/** The last 24 hours in quarters of an hour. */
export const quarters = (reader: Reader) => stretches(reader, QUARTER_MS, QUARTERS);

/** The last 24 hours of one reference in quarters of an hour. */
export function quartersOf(data: PageData, reference: string, reader: Reader): Bucket[] {
  const history = historyOf(data, reference);
  return quarters(reader).map(({ from, to }) => ({
    from,
    to,
    ...measure(history, from, to),
  }));
}

/** The share of the last 24 hours in which the status page reported normal operation. */
export const dayShare = (data: PageData, reference: string, { now }: Reader): number | null =>
  share(measure(historyOf(data, reference), new Date(now.getTime() - DAY_MS), now));

/**
 * Measures any stretch of the last 31 days of one reference: by the finished hours that lie in it,
 * and after them by the single readings.
 */
export function recordOf(data: PageData, reference: string): (stretch: Span) => Measured {
  const history = historyOf(data, reference);
  const runs = (data.hours[reference] ?? []).map((run) => {
    const start = Date.parse(run.from);
    return { ...run, start, end: start + run.hours * HOUR_MS };
  });
  const finished = runs.at(-1)?.end ?? 0;
  return ({ from, to }) => {
    const firstHour = Math.ceil(from.getTime() / HOUR_MS) * HOUR_MS;
    const parts = runs.flatMap(({ start, end, normal, down, known }) => {
      const length = Math.min(end, to.getTime()) - Math.max(start, firstHour);
      const hours = Math.floor(length / HOUR_MS);
      if (hours <= 0) return [];
      return [{ normal: normal * hours, down: down * hours, known: known * hours }];
    });
    if (to.getTime() > finished) {
      parts.push(measure(history, new Date(Math.max(finished, from.getTime())), to));
    }
    return together(parts);
  };
}

/** The worst state in a stretch, or null without a reading. */
export function worstIn({ normal, down, known }: Measured): ReportedState | null {
  if (known === 0) return null;
  if (down > 0) return "Down";
  return normal < known ? "Degraded" : "Operational";
}

export const together = (parts: readonly Measured[]): Measured =>
  parts.reduce<Measured>(
    (sum, { normal, down, known }) => ({
      normal: sum.normal + normal,
      down: sum.down + down,
      known: sum.known + known,
    }),
    { normal: 0, down: 0, known: 0 },
  );

/** Two decimals, rounded down, so only a stretch without any trouble reads 100.00%. */
export const percent = (value: number): string =>
  `${(Math.floor(value * 10_000 + 1e-6) / 100).toFixed(2)}%`;

/** An amount in dollars, such as $1,234.50. */
export const dollars = (amount: number): string =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** How fast a product answered the probes of the last 24 hours, in milliseconds. */
export interface Responses {
  /** The median of each quarter of an hour, or null without a response. */
  quarters: (number | null)[];
  /** The slowest response in each quarter of an hour that had a slow one. */
  slow: (number | null)[];
  /** How many responses were slow. */
  slowCount: number;
  nominal: number;
  highest: number;
  latest: number;
}

/** A response that takes longer than this is slow. */
const SLOW_MS = 500;

export function responsesOf(data: PageData, reference: string, reader: Reader): Responses | null {
  const since = new Date(data.slots.since).getTime();
  const answers = (data.slots.responses[reference] ?? []).flatMap((ms, slot) =>
    ms === null ? [] : [{ at: since + slot * SLOT_MS, ms }],
  );
  const between = (from: number, to: number) =>
    answers.filter(({ at }) => at >= from && at < to).map(({ ms }) => ms);
  const parts = quarters(reader).map(({ from }) =>
    between(from.getTime(), from.getTime() + QUARTER_MS),
  );
  const day = between(reader.now.getTime() - DAY_MS, Infinity);
  const nominal = median(day);
  const latest = day.at(-1);
  if (nominal === null || latest === undefined) return null;
  const isSlow = (ms: number) => ms > SLOW_MS;
  return {
    quarters: parts.map(median),
    slow: parts.map((part) => (part.some(isSlow) ? Math.max(...part) : null)),
    slowCount: day.filter(isSlow).length,
    nominal,
    highest: Math.max(...day),
    latest,
  };
}

export function median(values: readonly number[]): number | null {
  const ordered = values.toSorted((a, b) => a - b);
  const upper = ordered[ordered.length >> 1];
  const lower = ordered[(ordered.length - 1) >> 1];
  return upper === undefined || lower === undefined ? null : Math.round((lower + upper) / 2);
}
