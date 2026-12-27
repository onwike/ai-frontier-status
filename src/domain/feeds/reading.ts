import type { ReportedState } from "../state.ts";

/** What one status feed said at one moment. */
export interface FeedReading {
  /** The state of each component the feed names, under the feed's own id or name for it. */
  states: ReadonlyMap<string, ReportedState>;
  /** What the feed says about a component by leaving it out. */
  unnamed: "Operational" | "Not listed";
}

export type FeedReader = (body: string) => FeedReading;
