import type { Catalog, Tracked } from "./catalog.ts";
import type { Notice } from "./feeds/notices.ts";

/** A notice, and the key of the status page it stands on. */
export type PageNotice = Notice & { page: string };

interface Place {
  page: string;
  id: string;
}

/** The components behind each reference. A provider and a platform have those of all their items. */
export function componentsBehind({
  providers,
  platforms,
}: Pick<Catalog, "providers" | "platforms">): Map<string, readonly Place[]> {
  const behind = ({ page: own, components }: Tracked): Place[] =>
    components.map(({ id, page = own }) => ({ page, id }));
  const owners = [
    ...providers.map(({ id, products }) => ({ owner: id, items: products })),
    ...platforms.map(({ id, parts }) => ({ owner: id, items: parts })),
  ];
  return new Map(
    owners.flatMap(({ owner, items }) => [
      [owner, items.flatMap(behind)] as const,
      ...items.map((item) => [`${owner}/${item.id}`, behind(item)] as const),
    ]),
  );
}

/** A notice that names no component is about an incident when both began or ended this close together. */
const NEAR_MS = 60 * 60_000;

/**
 * Whether a status page wrote about an incident. Null when it's silent and the board has read none of the
 * pages behind the incident since the opening, or when the board began to ask for them after the end.
 */
export function isConfirmed(
  incident: { openedAt: string; closedAt: string | null },
  components: readonly Place[],
  notices: readonly PageNotice[],
  reads: ReadonlyMap<string, { readAt: string | null; watchedFrom: string }>,
): boolean | null {
  if (noticesOn(incident, components, notices) !== null) return true;
  const { openedAt, closedAt } = incident;
  const read = components.some(({ page }) => {
    const { readAt = null, watchedFrom = "" } = reads.get(page) ?? {};
    return (readAt ?? "") >= openedAt && (closedAt === null || closedAt >= watchedFrom);
  });
  return read ? false : null;
}

/**
 * What the status pages wrote about an incident on the board, the earliest first. The one that began
 * nearest to the opening gives the title. The others count only if they name one of the components.
 */
export function noticesOn(
  { openedAt, closedAt }: { openedAt: string; closedAt: string | null },
  components: readonly Place[],
  notices: readonly PageNotice[],
): { title: string; notices: readonly PageNotice[] } | null {
  const during = notices.filter(
    ({ page, components: named, startedAt, endedAt }) =>
      (closedAt === null || startedAt <= closedAt) &&
      (endedAt === null || endedAt >= openedAt) &&
      components.some(
        (one) =>
          one.page === page &&
          (named.length === 0
            ? apart(startedAt, openedAt) <= NEAR_MS || apart(endedAt, closedAt) <= NEAR_MS
            : named.includes(one.id)),
      ),
  );
  const [nearest] = during.toSorted(
    (a, b) => apart(a.startedAt, openedAt) - apart(b.startedAt, openedAt),
  );
  if (nearest === undefined) return null;
  return {
    title: nearest.title,
    notices: during
      .filter((notice) => notice === nearest || notice.components.length > 0)
      .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
  };
}

/**
 * When an incident began, or ended if it's over, by the notices on it. That time lies after the last
 * reading before the change and not after the poll that noticed it. Null without such a time.
 */
export function ownChange(
  { openedAt, closedAt }: { openedAt: string; closedAt: string | null },
  notices: readonly Notice[],
  lastRead: string | null,
): string | null {
  if (lastRead === null) return null;
  const times = notices.flatMap(({ startedAt, endedAt }) => {
    const at = closedAt === null ? startedAt : endedAt;
    return at !== null && at > lastRead && at <= (closedAt ?? openedAt) ? [at] : [];
  });
  return times.toSorted().at(closedAt === null ? 0 : -1) ?? null;
}

/** The time between two moments. Without one of them it's not a number. */
const apart = (one: string | null, other: string | null): number =>
  Math.abs(Date.parse(one ?? "") - Date.parse(other ?? ""));
