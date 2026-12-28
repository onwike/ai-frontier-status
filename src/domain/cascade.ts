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
export interface Flagged<I extends Incident> {
  /** The platform's incident. */
  cause: I;
  /** The ids of the providers. */
  providers: string[];
  /** The incidents of their products that depend on the part in trouble. */
  products: I[];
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
export function flaggedCascades<I extends Incident>(
  catalog: Catalog,
  incidents: readonly I[],
): Flagged<I>[] {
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
    return providers.length === 0 ? [] : [{ cause, providers, products: troubled }];
  });
}

const overlap = (a: Incident, b: Incident): boolean =>
  (a.closedAt === null || b.openedAt < a.closedAt) &&
  (b.closedAt === null || a.openedAt < b.closedAt);

/** The longest time after a platform's trouble in which a provider's still counts as following it. */
const FOLLOWS_WITHIN_MS = 60 * 60_000;

/** Whether the trouble of a provider began with that of a platform, or soon after it. */
export function follows(platform: Date, provider: Date): boolean {
  const after = provider.getTime() - platform.getTime();
  return after >= 0 && after <= FOLLOWS_WITHIN_MS;
}

/** The last cascade that is over and in which a provider with degraded performance followed. */
export function lastCascade(
  catalog: Catalog,
  incidents: readonly RatedIncident[],
): PastCascade | null {
  const inOrder = incidents.toSorted((a, b) => a.openedAt.localeCompare(b.openedAt));
  const past = flaggedCascades(catalog, inOrder).flatMap(({ cause: platform, ...flagged }) => {
    const following = inOrder.filter(
      (one) =>
        one.worst === "Degraded" && follows(new Date(platform.openedAt), new Date(one.openedAt)),
    );
    const providers = flagged.providers.flatMap((id) => {
      const products = flagged.products.filter(({ reference }) => reference.startsWith(`${id}/`));
      return (
        following.find(
          (one) => one.reference === id && products.some((product) => overlap(product, one)),
        ) ?? []
      );
    });
    const isOver = [platform, ...providers].every(({ closedAt }) => closedAt !== null);
    return isOver && providers.length > 0 ? [{ platform, providers }] : [];
  });
  return past.at(-1) ?? null;
}
