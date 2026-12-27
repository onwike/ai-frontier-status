import type { Poll } from "../domain/official.ts";

/** The last good reading of each feed, for the rules that set the states. */
export const lastReadings: (db: D1Database) => Promise<Map<string, Poll>> = () =>
  Promise.resolve(new Map<string, Poll>());
