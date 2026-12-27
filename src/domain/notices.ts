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

/**
 * Whether a status page wrote about an incident. Null while none of the pages behind it has been read
 * since the incident opened.
 */
export function isConfirmed(
  incident: { openedAt: string; closedAt: string | null },
  components: readonly Place[],
  notices: readonly PageNotice[],
  reads: ReadonlyMap<string, { readAt: string | null }>,
): boolean | null {
  const read = components.some(({ page }) => (reads.get(page)?.readAt ?? "") >= incident.openedAt);
  return read ? noticesOn(incident, components, notices) !== null : null;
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
      components.some((one) => one.page === page && (named.length === 0 || named.includes(one.id))),
  );
  const distance = ({ startedAt }: PageNotice) =>
    Math.abs(Date.parse(startedAt) - Date.parse(openedAt));
  const [nearest] = during.toSorted((a, b) => distance(a) - distance(b));
  if (nearest === undefined) return null;
  return {
    title: nearest.title,
    notices: during
      .filter((notice) => notice === nearest || notice.components.length > 0)
      .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
  };
}
