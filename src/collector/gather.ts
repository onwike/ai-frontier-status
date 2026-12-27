import type { Catalog } from "../domain/catalog.ts";
import { FEED_READERS, type FeedFormat } from "../domain/feeds/readers.ts";
import type { FeedReading } from "../domain/feeds/reading.ts";
import { ShapeError } from "../domain/shape.ts";

export interface Feed {
  url: string;
  format: FeedFormat;
}

/** What one poll got from one feed. Only a reading that its reader accepts counts as gathered. */
export type Gather = { url: string; at: Date; /** The answer as it came. */ body?: string } & (
  | { outcome: "read"; reading: FeedReading }
  | { outcome: "timeout" | "unreachable" | "refused" | "malformed"; detail: string }
);

export interface GatherOptions {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  timeoutMs?: number;
}

/** A Worker can wait for six answers at a time, so a seventh request would spend its timeout in a queue. */
export const AT_ONCE = 6;
export const TIMEOUT_MS = 10_000;
export const HEADERS = {
  "user-agent": "ai-frontier-status (+https://github.com/onwike/ai-frontier-status)",
};

/** Every feed the catalog reads, once. */
export function feedsOf({ pages }: Catalog): Feed[] {
  const named = Object.values(pages).filter(({ namedBy }) => namedBy !== null);
  return [...new Map(named.flatMap(({ feeds }) => feeds).map((feed) => [feed.url, feed])).values()];
}

/** Reads every feed and returns one entry for each, in the order given. */
export const gatherAll = (feeds: readonly Feed[], options: GatherOptions): Promise<Gather[]> =>
  inTurn(feeds, AT_ONCE, (feed) => gather(feed, options));

/** Works through a list, never on more than `atOnce` entries at a time, and keeps its order. */
export async function inTurn<T, R>(
  entries: readonly T[],
  atOnce: number,
  work: (entry: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const queue = entries.entries();
  const next = async () => {
    for (const [index, entry] of queue) results[index] = await work(entry);
  };
  await Promise.all(Array.from({ length: atOnce }, next));
  return results;
}

async function gather(
  { url, format }: Feed,
  { fetch, now, timeoutMs = TIMEOUT_MS }: GatherOptions,
): Promise<Gather> {
  const signal = AbortSignal.timeout(timeoutMs);
  let body = "";
  try {
    const response = await fetch(url, { headers: HEADERS, cache: "no-store", signal });
    if (!response.ok) {
      await response.body?.cancel();
      return { url, at: now(), outcome: "refused", detail: `HTTP ${String(response.status)}` };
    }
    body = await response.text();
    return { url, at: now(), outcome: "read", reading: FEED_READERS[format](body), body };
  } catch (error) {
    if (error instanceof ShapeError) {
      return { url, at: now(), outcome: "malformed", detail: error.message, body };
    }
    if (signal.aborted) {
      return { url, at: now(), outcome: "timeout", detail: `${String(timeoutMs)} ms` };
    }
    return { url, at: now(), outcome: "unreachable", detail: "The connection failed." };
  }
}
