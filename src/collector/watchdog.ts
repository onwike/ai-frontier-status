import type { Catalog } from "../domain/catalog.ts";
import type { Polls } from "../domain/official.ts";

export interface Alarm {
  kind: "frozen poll" | "missing source" | "stale source" | "missing component";
  /** The feed's address, the component's name with its page, or "collector". */
  subject: string;
}

interface LastPoll {
  scheduledAt: Date;
  /** The feeds it has an entry for. */
  gathered: ReadonlySet<string>;
}

export const findAlarms: (
  catalog: Catalog,
  last: LastPoll | null,
  polls: Polls,
  now: Date,
) => Alarm[] = () => [];

/** Raises what is new, clears what is over, and says whether the poll is running. */
export const watch: (db: D1Database, catalog: Catalog, now: Date) => Promise<boolean> = () =>
  Promise.resolve(false);
