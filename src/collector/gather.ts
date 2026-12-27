import type { Catalog } from "../domain/catalog.ts";
import type { FeedFormat } from "../domain/feeds/readers.ts";
import type { FeedReading } from "../domain/feeds/reading.ts";

export interface Feed {
  url: string;
  format: FeedFormat;
}

/** What one poll got from one feed. Only a reading that its reader accepts counts as gathered. */
export type Gather = { url: string; at: Date } & (
  | { outcome: "read"; reading: FeedReading }
  | { outcome: "timeout" | "unreachable" | "refused" | "malformed"; detail: string }
);

export interface GatherOptions {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  timeoutMs?: number;
}

/** Every feed the catalog reads, once. */
export const feedsOf: (catalog: Catalog) => Feed[] = () => [];

/** Reads every feed and returns one entry for each, in the order given. */
export const gatherAll: (
  feeds: readonly Feed[],
  options: GatherOptions,
) => Promise<Gather[]> = () => Promise.resolve([]);
