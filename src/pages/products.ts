import type { State } from "../domain/state.ts";

/** Something with a state, and the page about it. */
export interface Entry {
  name: string;
  state: State;
  href: string | null;
}

export interface ProductEntry extends Entry {
  /** "Consumer app" */
  kind: string;
  /** Its status page reports normal operation, but something it depends on is in trouble. */
  atRisk: boolean;
  /** "Probe: reachable, 344 ms nominal" */
  probe: string;
  components: Folded<Omit<Entry, "href">>;
  dependsOn: readonly Entry[];
  /** It runs on its provider's own machines. */
  ownInfrastructure: boolean;
}

/** A list that shows its first entries, and the rest of them on request. */
export interface Folded<T> {
  shown: readonly T[];
  rest: readonly T[];
}

export const folded: <T>(items: readonly T[], most: number) => Folded<T> = () => ({
  shown: [],
  rest: [],
});

export const componentList: (
  components: readonly { name: string; state: State }[],
) => ProductEntry["components"] = () => ({ shown: [], rest: [] });
