/** The board counts money in billionths of a dollar, so sums stay whole. */
export const DOLLAR = 1_000_000_000;

/** Every paid call stops once less than a cent of the monthly limit is left. */
const LAST_CENT = DOLLAR / 100;

const DAY_MS = 86_400_000;

export interface Activity {
  /** Whether its switch is on. */
  on: boolean;
  /** Whether a cap of its own bounds it, so that it also runs while no monthly limit is set. */
  capped: boolean;
  /** The most that one call can cost. */
  highestCost: number;
}

export interface Budget {
  /** The monthly limit, or null while none is set. */
  limit: number | null;
  /** What the month has cost so far, with the money set aside for calls that still run, or null while a bill isn't current. */
  spent: number | null;
}

/** Whether a call that costs money may go out. */
export function mayRun({ on, capped, highestCost }: Activity, { limit, spent }: Budget): boolean {
  if (!on) return false;
  if (limit === null) return capped;
  return spent !== null && spent <= ceilingFor(limit, highestCost);
}

/** Whether the limit has no more room for any paid call, or null while the cost of the month isn't known. */
export function limitReached({ limit, spent }: Budget): boolean | null {
  if (limit === null) return false;
  return spent === null ? null : spent > ceilingFor(limit, 0);
}

/** Whether a bill whose amounts reach up to the given time still tells what its source costs. */
export const isCurrent = (asOf: string | null, now: Date): boolean =>
  asOf !== null && now.getTime() - Date.parse(asOf) <= DAY_MS;

/** The most that the month may have cost before such a call. */
export const ceilingFor = (limit: number, highestCost: number): number =>
  limit - Math.max(highestCost, LAST_CENT);

/** Reads the monthly limit from its setting in dollars. Anything but an amount is a limit of zero. */
export function limitFrom(setting: unknown): number | null {
  if (setting === undefined) return null;
  const isAmount = typeof setting === "number" && Number.isFinite(setting) && setting >= 0;
  return isAmount ? Math.round(setting * DOLLAR) : 0;
}

/** The month (UTC) of a time, such as "2026-12". As text it comes before each of its days. */
export const monthOf = (at: Date): string => at.toISOString().slice(0, 7);
