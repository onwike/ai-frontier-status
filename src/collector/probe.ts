import type { Catalog } from "../domain/catalog.ts";
import type { Probe } from "../domain/probes.ts";
import type { GatherOptions } from "./gather.ts";

/** Asks each product's public address once and saves the answers. */
export const probeAll: (
  db: D1Database,
  catalog: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
) => Promise<void> = () => Promise.resolve();

/** The newest probes of each product, oldest first, as the board reads them. */
export const currentProbes: (db: D1Database, now: Date) => Promise<Map<string, Probe[]>> = () =>
  Promise.resolve(new Map<string, Probe[]>());
