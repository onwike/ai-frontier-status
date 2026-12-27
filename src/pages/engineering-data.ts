/** The name of the entry that holds the board's records about itself. */
export const ENGINEERING_KEY = "engineering";

/** What the engineering page shows. It's plain JSON, and every time in it is UTC text. */
export interface EngineeringData {
  reliability: Reliability;
}

export interface Reliability {
  window: { days: number; from: string; to: string };
  computedAt: string;
  targetPercent: number;
  polls: {
    everyMinutes: number;
    expected: number;
    run: number;
    onTime: number;
    late: number;
    missed: number;
    onTimePercent: number | null;
    /** The median time from start to finish. */
    typicalSeconds: number | null;
  };
  /** Late and missed polls together, against the number that the target allows. */
  errorBudget: { allowed: number; used: number; spent: boolean; allowedInFullWindow: number };
  /** The hours with a late or a missed poll, the earliest first. */
  hours: { from: string; late: number; missed: number }[];
  /** The time in which every source was under the given age. */
  freshness: {
    underMinutes: number;
    minutes: number;
    freshMinutes: number;
    percent: number | null;
  };
  /** The board's own alarms, the newest first. */
  alarms: { kind: string; subject: string; raisedAt: string; clearedAt: string | null }[];
}
