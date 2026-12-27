/** The board counts money in billionths of a dollar, so sums stay whole. */
export const DOLLAR = 1_000_000_000;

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
  /** What the month has cost so far, with the money set aside for calls that still run. */
  spent: number;
}

/** Whether a call that costs money may go out. */
export const mayRun: (activity: Activity, budget: Budget) => boolean = () => false;

/** Reads the monthly limit from its setting in dollars. Anything but an amount is a limit of zero. */
export const limitFrom: (setting: unknown) => number | null = () => null;

/** The month (UTC) of a time, such as "2026-12". As text it comes before each of its days. */
export const monthOf: (at: Date) => string = () => "";
