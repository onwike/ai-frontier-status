import type { Catalog } from "./catalog.ts";
import type { Polls } from "./official.ts";
import type { Probe, ProbeClass } from "./probes.ts";
import type { State } from "./state.ts";

export interface Board {
  /** Under references such as "openai/chatgpt". */
  products: ReadonlyMap<string, ProductReading>;
  /** The state of each platform and of each of its parts, such as "aws" and "aws/us-east-1". */
  platforms: ReadonlyMap<string, State>;
}

interface ProductReading {
  /** From the official status page alone. */
  state: State;
  /** What the board's own probes found, beside the official state. */
  probe: ProbeClass | null;
  dependsOn: readonly { name: string; state: State }[];
}

interface Readings {
  polls: Polls;
  /** The current probes of each product, oldest first, under its reference. */
  probes: ReadonlyMap<string, readonly Probe[]>;
}

export const readBoard: (catalog: Catalog, readings: Readings, now: Date) => Board = () => ({
  products: new Map(),
  platforms: new Map(),
});
