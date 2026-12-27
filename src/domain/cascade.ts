import type { Catalog } from "./catalog.ts";
import type { State } from "./state.ts";

export interface Cascade {
  /** The part or product in trouble, such as "aws/us-east-1". */
  cause: string;
  state: "Degraded" | "Down";
  /** The products that depend on it while their own status page reports normal operation. */
  atRisk: string[];
  /** How many depend on it, as a floor. */
  reach: string;
}

export const cascades: (
  catalog: Catalog,
  states: ReadonlyMap<string, State>,
) => Cascade[] = () => [];
