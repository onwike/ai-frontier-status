import type { Catalog } from "../domain/catalog.ts";
import { FEED_READERS, type FeedFormat } from "../domain/feeds/readers.ts";
import type { FeedReading } from "../domain/feeds/reading.ts";
import { ShapeError } from "../domain/shape.ts";

export interface Feed {
  url: string;
  format: FeedFormat;
}

/** What an address answered. Only a reading that its reader accepts counts as read. */
type Answer<T> = { url: string; at: Date; /** The answer as it came. */ body?: string } & (
  | { outcome: "read"; reading: T }
  | { outcome: "refused"; status: number; detail: string }
  | { outcome: "timeout" | "unreachable" | "malformed"; detail: string }
);

/** What one poll got from one feed. */
export type Gather = Answer<FeedReading>;

export interface GatherOptions {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  timeoutMs?: number;
}

/** What a request with a key in its headers adds to a plain one. */
export interface KeyedRequest {
  method?: "POST";
  headers: Readonly<Record<string, string>>;
  body?: string;
}

export const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

/** The number of answers that a Worker can wait for at a time. */
export const AT_ONCE = 6;
export const TIMEOUT_MS = 10_000;
/** Several times the longest answer of any source. */
const MOST_MEGABYTES = 8;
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
  inTurn(feeds, AT_ONCE, ({ url, format }) => ask(url, FEED_READERS[format], options));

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

/** Asks one address and reads what it answers. A request with a key follows no redirect. */
export async function ask<T>(
  url: string,
  read: (body: string) => T,
  { fetch, now, timeoutMs = TIMEOUT_MS }: GatherOptions,
  keyed?: KeyedRequest,
): Promise<Answer<T>> {
  const signal = AbortSignal.timeout(timeoutMs);
  let body = "";
  try {
    const response = await fetch(url, {
      ...(keyed && { ...keyed, redirect: "manual" }),
      headers: { ...HEADERS, ...keyed?.headers },
      cache: "no-store",
      signal,
    });
    body = await textOf(response);
    if (!response.ok) {
      return {
        url,
        at: now(),
        outcome: "refused",
        status: response.status,
        detail: `HTTP ${String(response.status)}`,
        body,
      };
    }
    return { url, at: now(), outcome: "read", reading: read(body), body };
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

/** The whole text of an answer. One that is too long is no answer, and the rest of it stays unread. */
async function textOf(response: Response): Promise<string> {
  const body: ReadableStream<Uint8Array> | null = response.body;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > MOST_MEGABYTES * 1024 * 1024) {
      throw new ShapeError(`The answer is longer than ${String(MOST_MEGABYTES)} MB.`);
    }
    chunks.push(chunk);
  }
  return new Response(new Blob(chunks)).text();
}
