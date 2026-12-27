import { STALE_AFTER_MINUTES } from "./freshness.ts";
import type { State } from "./state.ts";

export type History = readonly { state: State; readAt: Date }[];

/** Milliseconds of normal operation, of an outage, and with any reading at all. */
export interface Measured {
  normal: number;
  down: number;
  known: number;
}

/**
 * The share of the time in which the official status page reports normal operation. It leaves out time
 * without a reading, and each reading counts until the next one or until it goes stale.
 */
export function availability(history: History, from: Date, to: Date): number | null {
  return share(measure(history, from, to));
}

export function share({ normal, known }: Measured): number | null {
  return known > 0 ? normal / known : null;
}

export function measure(history: History, from: Date, to: Date): Measured {
  const ordered = history.toSorted((a, b) => a.readAt.getTime() - b.readAt.getTime());
  const measured = { normal: 0, down: 0, known: 0 };
  ordered.forEach(({ state, readAt }, index) => {
    if (state === "Unknown" || state === "Not listed") return;
    const next = ordered[index + 1]?.readAt.getTime() ?? Infinity;
    const stale = readAt.getTime() + STALE_AFTER_MINUTES * 60_000;
    const start = Math.max(readAt.getTime(), from.getTime());
    const length = Math.max(0, Math.min(next, stale, to.getTime()) - start);
    measured.known += length;
    if (state === "Operational") measured.normal += length;
    if (state === "Down") measured.down += length;
  });
  return measured;
}
