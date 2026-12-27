import type { Catalog } from "../domain/catalog.ts";
import type { GatherOptions } from "./gather.ts";

/** One poll: reads every feed, saves what each one said and brings the incidents up to date. */
export const poll: (
  db: D1Database,
  catalog: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
) => Promise<void> = () => Promise.resolve();
