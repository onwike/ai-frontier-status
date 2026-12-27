import type { Catalog } from "../domain/catalog.ts";
import { officialStates } from "../domain/official.ts";
import { providerStates } from "../domain/posture.ts";
import type { State } from "../domain/state.ts";
import { saveFigures } from "./figures.ts";
import { feedsOf, gatherAll, type GatherOptions } from "./gather.ts";
import { readHistories } from "./notices.ts";
import { saveSnapshot } from "./snapshots.ts";
import { finishPoll, lastReadings, noteFreshness, saveGathers, startPoll } from "./store.ts";

export interface Storage {
  db: D1Database;
  snapshots: R2Bucket;
}

/** One poll: reads every feed, saves what each one said, and brings incidents and figures up to date. */
export async function poll(
  { db, snapshots }: Storage,
  catalog: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
): Promise<void> {
  if (!(await startPoll(db, scheduledAt, options.now()))) return;
  const feeds = feedsOf(catalog);
  await noteFreshness(db, scheduledAt, feeds);
  const gathers = await gatherAll(feeds, options);
  await saveGathers(db, scheduledAt, gathers);
  const now = options.now();
  const official = officialStates(catalog, await lastReadings(db), now);
  const states = new Map<string, State>([...official, ...providerStates(catalog, official)]);
  await finishPoll(db, scheduledAt, states, now);
  await saveFigures(db, [...states.keys()], scheduledAt);
  await saveSnapshot(snapshots, scheduledAt, gathers, states);
  await readHistories(db, catalog, options);
}
