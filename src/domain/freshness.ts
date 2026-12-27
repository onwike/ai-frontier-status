/** A reading older than this shows as Unknown. One that is exactly this old still counts. */
export const STALE_AFTER_MINUTES = 15;

/** A reading stamped further ahead than the limit fails too. */
export function isFresh(readAt: Date, now: Date): boolean {
  const age = Math.abs(now.getTime() - readAt.getTime());
  return age <= STALE_AFTER_MINUTES * 60_000;
}

/** How long, between two times, the last readings of all sources were fresh. One without any never is. */
export function freshTime(readings: readonly (Date | undefined)[], from: Date, to: Date): number {
  const oldest = Math.min(...readings.map((readAt) => readAt?.getTime() ?? -Infinity));
  const end = Math.min(oldest + STALE_AFTER_MINUTES * 60_000, to.getTime());
  return Math.max(0, end - from.getTime());
}
