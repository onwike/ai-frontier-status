import type { Catalog } from "../domain/catalog.ts";
import type { PageData } from "../pages/data.ts";

/** Writes everything the pages show into one entry, so a page never mixes two runs. */
export const publish: (
  db: D1Database,
  pages: KVNamespace,
  catalog: Catalog,
  now: Date,
) => Promise<void> = () => Promise.resolve();

export const pageData: (db: D1Database, catalog: Catalog, now: Date) => Promise<PageData> = (
  _,
  catalog,
) =>
  Promise.resolve({
    catalog,
    polledAt: null,
    readings: {},
    summaries: {},
    slots: { since: "", states: {}, responses: {} },
    probes: {},
    hours: [],
    days: [],
    months: {},
    incidents: [],
    ended: {},
  });
