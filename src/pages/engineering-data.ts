import type { SpendingData } from "./spending-data.ts";

/** The name of the entry that holds the board's records about itself. */
export const ENGINEERING_KEY = "engineering";

/**
 * What the engineering page shows. It's plain JSON, and every time in it is UTC text. Each part has an
 * address of its own, such as /engineering/runs.json.
 */
export interface Records extends EngineeringData {
  build: BuildReport;
  spending: SpendingData;
}

export const recordAt = (name: keyof Records): string => `/engineering/${name}.json`;

export const RECORDS = [
  "reliability",
  "accuracy",
  "processor",
  "runs",
  "build",
  "spending",
] as const satisfies readonly (keyof Records)[];

/** What the board records about itself. */
export interface EngineeringData {
  reliability: Reliability;
  accuracy: Accuracy;
  processor?: Processor;
  runs: Runs;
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
  /** The readings that the polls should have brought, one of each feed, and those that came. */
  readings?: { expected: number; read: number; percent: number | null };
  /** Each status page with its last good reading and its longest time without one, the longest first. */
  sources?: {
    page: string;
    lastReadAt: string | null;
    /** The first try in the window, while no reading has come. */
    unreadSince: string | null;
    longestGapMinutes: number;
  }[];
  /** The board's own alarms up to the last run, the open ones first and then the newest. */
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
  unknown?: UnknownStates;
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

/** The states that the polls set, with those of missed polls once the last readings were too old. */
export interface UnknownStates {
  states: number;
  unknown: number;
  percent: number | null;
  /** The most frequent first. */
  causes: { cause: string; states: number; percent: number }[];
}

/** The processor time of the collector's jobs over the last 24 hours. */
export interface Processor {
  window: { hours: number; from: string; to: string };
  computedAt: string;
  /** This share of a job's runs, in percent, needed the given time or less. */
  percentile: number;
  budgetMs: number;
  /** The slowest first. */
  jobs: { name: string; runs: number; ms: number }[];
}

/** When each part of the board last did its work, and the numbers it works by. */
export interface Runs {
  computedAt: string;
  everyMinutes: number;
  /** A reading older than this shows as Unknown. */
  staleAfterMinutes: number;
  /** How long every raw answer of a status page stays. */
  snapshotDays: number;
  providers: number;
  platforms: number;
  /** The last run of each part, except for a part that's switched off. */
  parts: Record<
    "sources" | "probes" | "poller" | "logs" | "database" | "snapshots" | "cache" | "switch",
    Run
  > &
    Partial<Record<"summarizer" | "email", Run>>;
}

export interface Run {
  /** The end of the last run that succeeded, or null before the first one. */
  succeededAt: string | null;
  /** Without another one for this long, the part is overdue. */
  limitMinutes: number;
}

/** How much of some code the tests cover, and the least that they have to, in percent. */
export interface Coverage {
  lines: number;
  functions: number;
  statements: number;
  target: number;
}

/** A pull request that changes the status rules, by the addresses of it and of its two commits. */
export interface RuleChange {
  /** The first line of the commit with the code. */
  title: string;
  pullRequest: string;
  /** The commit with the failing test. */
  tests: string;
  code: string;
}

/** What CI found out about the code of a build. */
export interface BuildReport {
  computedAt: string;
  commit: string;
  /** The address of the CI run. */
  run: string;
  /** The names of the checks that passed. */
  checks: string[];
  /** How many tests passed. */
  tests: { unit: number; workers: number; browser: number };
  /** What the tests cover of all code, and of the trust-critical code alone. */
  coverage: Partial<Record<"overall" | "trustCritical", Coverage>>;
  accessibility: { standard: string; scans: number; issues: number };
  /** The scores of the measured pages, out of 100. */
  lighthouse: { pages: number; lowest: number; highest: number };
  /** The newest first. */
  rules?: RuleChange[];
}
