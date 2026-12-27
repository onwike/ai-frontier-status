/** The name of the entry that holds the board's records about itself. */
export const ENGINEERING_KEY = "engineering";

/** What the engineering page shows. It's plain JSON, and every time in it is UTC text. */
export interface EngineeringData {
  reliability: Reliability;
  accuracy: Accuracy;
}

/** What the figures cover, and when the collector computed them. */
interface Computed {
  window: { days: number; from: string; to: string };
  computedAt: string;
}

export interface Reliability extends Computed {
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

export interface Accuracy extends Computed {
  probes: {
    /** The probes that could be compared with an official state, and how many of them agreed. */
    compared: number;
    agreed: number;
    agreementPercent: number | null;
    /** The stretches in which a product's probes disagreed with its official state. */
    disagreements: number;
  };
  cascades: {
    flagged: number;
    confirmed: number;
    /** The newest first. */
    list: {
      startedAt: string;
      endedAt: string | null;
      platform: string;
      providers: string[];
      /** Whether the platform's status page wrote about it, or null when the board can't tell. */
      confirmed: boolean | null;
    }[];
  };
}
