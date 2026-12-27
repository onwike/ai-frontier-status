/** A reading older than this shows as Unknown. One that is exactly this old still counts. */
export const STALE_AFTER_MINUTES = 15;

/** A reading stamped further ahead than the limit fails too. */
export function isFresh(readAt: Date, now: Date): boolean {
  const age = Math.abs(now.getTime() - readAt.getTime());
  return age <= STALE_AFTER_MINUTES * 60_000;
}

export const freshTime: (
  readings: readonly (Date | undefined)[],
  from: Date,
  to: Date,
) => number = () => 0;
