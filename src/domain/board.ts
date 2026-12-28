import { cascades } from "./cascade.ts";
import type { Catalog } from "./catalog.ts";
import { officialStates, ratedComponents, type Polls } from "./official.ts";
import { providerStates, reachesOf, type Reach } from "./posture.ts";
import { currentClass, type LatestProbes, type ProbeClass } from "./probes.ts";
import type { State } from "./state.ts";

export interface Board {
  providers: ReadonlyMap<string, State>;
  /** Under references such as "openai/chatgpt". */
  products: ReadonlyMap<string, ProductReading>;
  /** The state of each platform and of each of its parts, such as "aws" and "aws/us-east-1". */
  platforms: ReadonlyMap<string, State>;
  reaches: readonly Reach[];
}

interface ProductReading {
  /** From the official status page alone. */
  state: State;
  /** What the status page says about each of its components. */
  components: readonly { name: string; state: State }[];
  /** What the board's own probes found, beside the official state. */
  probe: ProbeClass | null;
  /** The parts and products that put it at risk while its own status page reports normal operation. */
  atRiskFrom: readonly string[];
  dependsOn: readonly { name: string; state: State }[];
}

interface Readings {
  polls: Polls;
  /** The last probes of each product, under its reference. */
  probes: ReadonlyMap<string, LatestProbes>;
}

export function readBoard(catalog: Catalog, { polls, probes }: Readings, now: Date): Board {
  const states = officialStates(catalog, polls, now);
  const spreading = cascades(catalog, states);
  const stateOf = (reference: string): State => states.get(reference) ?? "Unknown";
  const products = new Map<string, ProductReading>();
  for (const provider of catalog.providers) {
    for (const product of provider.products) {
      const reference = `${provider.id}/${product.id}`;
      products.set(reference, {
        state: stateOf(reference),
        components: ratedComponents(product, catalog.pages, polls, now).map(({ name, state }) => ({
          name,
          state,
        })),
        probe: product.restricted ? "Restricted" : currentClass(probes.get(reference), now),
        atRiskFrom: spreading
          .filter(({ atRisk }) => atRisk.includes(reference))
          .map(({ cause }) => cause),
        dependsOn: product.dependsOn
          .flatMap((dependency) => ("on" in dependency ? dependency.on : [dependency.text]))
          .map((name) => ({ name, state: stateOf(name) })),
      });
    }
  }
  return {
    providers: providerStates(catalog, states),
    products,
    platforms: new Map([...states].filter(([reference]) => !products.has(reference))),
    reaches: reachesOf(catalog, states),
  };
}
