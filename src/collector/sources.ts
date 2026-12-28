import type { Catalog } from "../domain/catalog.ts";
import { trustedFeeds } from "../domain/official.ts";
import type { FeedReadings } from "../domain/reliability.ts";
import type { Reliability } from "../pages/engineering-data.ts";
import { MINUTE_MS } from "../pages/figures.ts";

type Source = Required<Reliability>["sources"][number];

/** A status page with the longest time that it went without a good reading. */
export type Gap = Omit<Source, "lastReadAt">;

/** The longest gap of each status page, which is that of its worst feed. A page without an entry has none. */
export function gapsOf(catalog: Catalog, readings: ReadonlyMap<string, FeedReadings>): Gap[] {
  return [...feedsByPage(catalog)].flatMap(([page, feeds]) => {
    const found = feeds.flatMap((url) => readings.get(url) ?? []);
    const longest = Math.max(0, ...found.map(({ longestGap }) => longestGap));
    if (longest === 0) return [];
    const unread = found.filter(({ read }) => read === 0).map(({ since }) => since);
    const unreadSince = unread.length === 0 ? null : new Date(Math.min(...unread)).toISOString();
    return [{ page, unreadSince, longestGapMinutes: inMinutes(longest) }];
  });
}

/** Adds the last good reading of each status page. The time since then is a gap as well. */
export function withLastReadings(
  { window, sources }: Pick<Reliability, "window"> & { sources: readonly Gap[] },
  catalog: Catalog,
  readAt: ReadonlyMap<string, string>,
  now: Date,
): Source[] {
  const pages = feedsByPage(catalog);
  const from = Date.parse(window.from);
  return sources
    .flatMap(({ page, unreadSince, longestGapMinutes: longest }) => {
      const feeds = pages.get(page);
      // The page has left the catalog since the last figures.
      if (feeds === undefined) return [];
      const lastReadAt = lastFullReading(feeds, readAt);
      const times = feeds.flatMap((url) => readAt.get(url) ?? []);
      if (lastReadAt === null && unreadSince !== null) times.push(unreadSince);
      const since = Date.parse(times.toSorted()[0] ?? now.toISOString());
      const current = inMinutes(now.getTime() - Math.max(from, since));
      return [
        {
          page,
          lastReadAt,
          unreadSince: lastReadAt === null ? unreadSince : null,
          longestGapMinutes: Math.max(longest, current),
        },
      ];
    })
    .toSorted((one, other) => other.longestGapMinutes - one.longestGapMinutes);
}

const inMinutes = (ms: number): number => Math.round(ms / MINUTE_MS);

/** The feeds that the board reads for each status page. Several entries of the catalog can share a page. */
function feedsByPage({ pages }: Catalog): Map<string, string[]> {
  const feeds = Object.values(pages).flatMap((page) =>
    trustedFeeds(page).map((feed) => ({ page: page.url, url: feed.url })),
  );
  const groups = Map.groupBy(feeds, ({ page }) => page);
  return new Map([...groups].map(([page, group]) => [page, group.map(({ url }) => url)]));
}

/** The time of the last good reading of each feed. */
export async function lastReadTimes(db: D1Database): Promise<Map<string, string>> {
  const { results } = await db
    .prepare("SELECT url, read_at AS at FROM readings")
    .all<{ url: string; at: string }>();
  return new Map(results.map(({ url, at }) => [url, at]));
}

/** The last time by which the board had read all of these feeds, or null while one has no reading. */
export function lastFullReading(
  feeds: readonly string[],
  readAt: ReadonlyMap<string, string>,
): string | null {
  const times = feeds.flatMap((url) => readAt.get(url) ?? []);
  return times.length === feeds.length ? (times.toSorted()[0] ?? null) : null;
}
