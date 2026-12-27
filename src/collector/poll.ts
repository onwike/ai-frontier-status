import type { Catalog } from "../domain/catalog.ts";
import { officialStates } from "../domain/official.ts";
import { feedsOf, gatherAll, type GatherOptions } from "./gather.ts";
import { finishPoll, lastReadings, saveGathers, startPoll } from "./store.ts";

/** One poll: reads every feed, saves what each one said and brings the incidents up to date. */
export async function poll(
  db: D1Database,
  catalog: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
): Promise<void> {
  if (!(await startPoll(db, scheduledAt, options.now()))) return;
  await saveGathers(db, scheduledAt, await gatherAll(feedsOf(catalog), options));
  const now = options.now();
  await finishPoll(db, scheduledAt, officialStates(catalog, await lastReadings(db), now), now);
}
