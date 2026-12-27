import type { Catalog } from "./catalog.ts";
import type { FeedReading } from "./feeds/reading.ts";
import type { State } from "./state.ts";

/** A good reading of a feed, and when it was taken. */
export interface Poll {
  readAt: Date;
  reading: FeedReading;
}

/** The last good reading of each feed, under the feed's address. */
export type Polls = ReadonlyMap<string, Poll>;

/** The official state of everything in the catalog, under its reference. */
export const officialStates: (
  catalog: Catalog,
  polls: Polls,
  now: Date,
) => Map<string, State> = () => new Map();
