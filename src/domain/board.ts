import type { Catalog } from "./catalog.ts";
import { officialStates, type Polls } from "./official.ts";
import { probeClass, type Probe, type ProbeClass } from "./probes.ts";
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

export function readBoard(catalog: Catalog, { polls, probes }: Readings, now: Date): Board {
  const states = officialStates(catalog, polls, now);
  const stateOf = (reference: string): State => states.get(reference) ?? "Unknown";
  const products = new Map<string, ProductReading>();
  for (const provider of catalog.providers) {
    for (const { id, dependsOn } of provider.products) {
      const reference = `${provider.id}/${id}`;
      products.set(reference, {
        state: stateOf(reference),
        probe: probeClass(probes.get(reference) ?? []),
        dependsOn: dependsOn
          .flatMap((dependency) => ("on" in dependency ? dependency.on : [dependency.text]))
          .map((name) => ({ name, state: stateOf(name) })),
      });
    }
  }
  return {
    products,
    platforms: new Map([...states].filter(([reference]) => !products.has(reference))),
  };
}
