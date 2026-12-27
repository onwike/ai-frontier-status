import type { State } from "../domain/state.ts";
import type { Gather } from "./gather.ts";

export const saveSnapshot: (
  bucket: R2Bucket,
  scheduledAt: Date,
  gathers: readonly Gather[],
  states: ReadonlyMap<string, State>,
) => Promise<void> = () => Promise.resolve();

export const expireSnapshots: (bucket: R2Bucket, now: Date) => Promise<void> = () =>
  Promise.resolve();
