import type { Catalog } from "../domain/catalog.ts";
import type { PageNotice } from "../domain/notices.ts";
import type { GatherOptions } from "./gather.ts";

export const historiesOf: (catalog: Catalog) => { page: string; url: string }[] = () => [];

export const readHistories: (
  db: D1Database,
  catalog: Catalog,
  options: GatherOptions,
) => Promise<void> = () => Promise.resolve();

export const lastNotices: (db: D1Database) => Promise<PageNotice[]> = () => Promise.resolve([]);
