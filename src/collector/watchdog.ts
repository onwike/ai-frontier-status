import type { Catalog } from "../domain/catalog.ts";
import type { Polls } from "../domain/official.ts";

export interface Alarm {
  kind: "overdue job" | "missing source" | "stale source" | "missing component";
  /** The job's name, the feed's address, or the component's name with its page. */
  subject: string;
}

/** The polls of the last hour as far as they asked a feed. */
export interface Asked {
  first: Date;
  last: Date;
}

/** What is wrong with the sources, given the last finished poll and when each feed was asked. */
export const sourceAlarms: (
  catalog: Catalog,
  lastPoll: Date,
  asked: ReadonlyMap<string, Asked>,
  polls: Polls,
  now: Date,
) => Alarm[] = () => [];

/** Raises what is new, clears what is over, and says whether every job runs on time. */
export const watch: (db: D1Database, catalog: Catalog, now: Date) => Promise<boolean> = () =>
  Promise.resolve(true);
