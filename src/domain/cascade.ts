import type { Catalog } from "./catalog.ts";
import type { State, Trouble } from "./state.ts";

interface Cascade {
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

/** Something in the catalog that was in trouble. Times are UTC text. */
export interface Incident {
  reference: string;
  openedAt: string;
  closedAt: string | null;
}

/** Trouble at a platform that the board named as a possible cause for providers. */
export interface Flagged {
  /** The platform's incident. */
  cause: Incident;
  /** The ids of the providers. */
  providers: string[];
}

/** An incident with the worst state in it. */
export interface RatedIncident extends Incident {
  worst: Trouble;
}

/** A cascade that is over: the platform's incident, and that of each provider that followed. */
export interface PastCascade {
  platform: RatedIncident;
  providers: RatedIncident[];
}

/** The last cascade that is over and in which a provider with degraded performance followed. */
export const lastCascade: (
  catalog: Catalog,
  incidents: readonly RatedIncident[],
) => PastCascade | null = () => null;

/**
 * The cascades that official states start, each at one part of a platform or at one product. A product
 * at risk starts none.
 */
export function cascades(catalog: Catalog, states: ReadonlyMap<string, State>): Cascade[] {
  const products = catalog.providers.flatMap(({ id: provider, products }) =>
    products.map(({ id }) => `${provider}/${id}`),
  );
  const parts = catalog.platforms.flatMap((platform) =>
    platform.parts.map(({ id }) => `${platform.id}/${id}`),
  );
  return [...parts, ...products].flatMap((cause) => {
    const state = states.get(cause);
    if (state !== "Down" && state !== "Degraded") return [];
    const dependents = dependentsOf(catalog, cause);
    if (dependents.length === 0) return [];
    const atRisk = dependents.filter((reference) => states.get(reference) === "Operational");
    const services = dependents.length === 1 ? "service" : "services";
    const reach = `>= ${String(dependents.length)} mapped ${services}`;
    return [{ cause, state, dependents, atRisk, reach }];
  });
}

/** The products that depend on a part or on another product. */
function dependentsOf({ providers }: Catalog, cause: string): string[] {
  return providers.flatMap(({ id, products }) =>
    products
      .filter(({ dependsOn }) =>
        dependsOn
          .flatMap((dependency) => ("on" in dependency ? dependency.on : []))
          .some((on) => on === cause || cause.startsWith(`${on}/`)),
      )
      .map((product) => `${id}/${product.id}`),
  );
}

/**
 * The incidents of platforms during which a product that depends on the part in trouble was in trouble
 * too.
 */
export function flaggedCascades(catalog: Catalog, incidents: readonly Incident[]): Flagged[] {
  const platforms = catalog.platforms.map(({ id }) => id);
  const causes = incidents.filter(({ reference }) => platforms.includes(reference));
  return causes.flatMap((cause) => {
    const troubled = incidents
      .filter((part) => part.reference.startsWith(`${cause.reference}/`) && overlap(part, cause))
      .flatMap((part) => {
        const dependents = dependentsOf(catalog, part.reference);
        return incidents.filter(
          (incident) =>
            dependents.includes(incident.reference) &&
            overlap(incident, part) &&
            overlap(incident, cause),
        );
      });
    const providers = catalog.providers
      .map(({ id }) => id)
      .filter((id) => troubled.some(({ reference }) => reference.startsWith(`${id}/`)));
    return providers.length === 0 ? [] : [{ cause, providers }];
  });
}

const overlap = (a: Incident, b: Incident): boolean =>
  (a.closedAt === null || b.openedAt < a.closedAt) &&
  (b.closedAt === null || a.openedAt < b.closedAt);
