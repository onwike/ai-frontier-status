import type { Catalog } from "./catalog.ts";
import type { State } from "./state.ts";

export type Rated = "Operational" | "Unknown" | "Degraded" | "Down";

export interface Named {
  name: string;
  state: Rated;
}

/** What a summary may speak about: the providers, or the products of one provider. */
export interface Posture {
  kind: "provider" | "product";
  items: readonly Named[];
  /** The platforms in trouble. */
  platforms: readonly Named[];
}

/** The posture of all providers together. A provider takes the worst state of its products. */
export const boardPosture: (
  catalog: Catalog,
  states: ReadonlyMap<string, State>,
) => Posture = () => ({ kind: "provider", items: [], platforms: [] });

export const providerPosture: (
  catalog: Catalog,
  provider: Catalog["providers"][number],
  states: ReadonlyMap<string, State>,
) => Posture = () => ({ kind: "product", items: [], platforms: [] });

/** The posture in at most two sentences, for when no checked summary is there. */
export const plainSummary: (posture: Posture) => string = () => "";
