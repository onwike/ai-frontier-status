import type { Catalog } from "./catalog.ts";
import type { Notice } from "./feeds/notices.ts";

export type PageNotice = Notice & { page: string };

interface Place {
  page: string;
  id: string;
}

export const componentsBehind: (catalog: Catalog) => Map<string, readonly Place[]> = () =>
  new Map();

export const noticesOn: (
  incident: { openedAt: string; closedAt: string | null },
  components: readonly Place[],
  notices: readonly PageNotice[],
) => { title: string; notices: readonly PageNotice[] } | null = () => null;
