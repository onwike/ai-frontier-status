import type { Catalog } from "./catalog.ts";
import type { State } from "./state.ts";

export interface Cascade {
  /** The part or product in trouble, such as "aws/us-east-1". */
  cause: string;
  state: "Degraded" | "Down";
  /** The products that depend on it. */
  dependents: string[];
  /** Those of them whose own status page reports normal operation. */
  atRisk: string[];
  /** How many depend on it, as a floor. */
  reach: string;
}

/**
 * The cascades that official states start, each at one part of a platform or at one product. A product
 * at risk starts none.
 */
export function cascades(catalog: Catalog, states: ReadonlyMap<string, State>): Cascade[] {
  const products = catalog.providers.flatMap((provider) =>
    provider.products.map(({ id, dependsOn }) => ({
      reference: `${provider.id}/${id}`,
      runsOn: dependsOn.flatMap((dependency) => ("on" in dependency ? dependency.on : [])),
    })),
  );
  const parts = catalog.platforms.flatMap((platform) =>
    platform.parts.map(({ id }) => ({ reference: `${platform.id}/${id}` })),
  );
  return [...parts, ...products].flatMap(({ reference: cause }) => {
    const state = states.get(cause);
    if (state !== "Down" && state !== "Degraded") return [];
    const dependents = products
      .filter(({ runsOn }) => runsOn.some((on) => on === cause || cause.startsWith(`${on}/`)))
      .map(({ reference }) => reference);
    if (dependents.length === 0) return [];
    const atRisk = dependents.filter((reference) => states.get(reference) === "Operational");
    const services = dependents.length === 1 ? "service" : "services";
    const reach = `>= ${String(dependents.length)} mapped ${services}`;
    return [{ cause, state, dependents, atRisk, reach }];
  });
}

export interface Incident {
  reference: string;
  openedAt: string;
  closedAt: string | null;
}

export const flaggedCascades: (
  catalog: Catalog,
  incidents: readonly Incident[],
) => { cause: Incident; providers: string[] }[] = () => [];
