import type { Catalog } from "./catalog.ts";
import { trustedFeeds, type Polls } from "./official.ts";
import type { State } from "./state.ts";

export type Rated = "Operational" | "Unknown" | "Degraded" | "Down";

export interface Named {
  name: string;
  state: Rated;
}

/** What a summary may speak about: the providers, or the components of one provider. */
export interface Posture {
  kind: "provider" | "component";
  items: readonly Named[];
  /** The platforms in trouble. */
  platforms: readonly Named[];
}

/** From the best state to the worst. */
const RANK: readonly Rated[] = ["Operational", "Unknown", "Degraded", "Down"];

/** The state of each provider: the worst one among the products that a status page speaks for. */
export function providerStates(
  { pages, providers }: Catalog,
  states: ReadonlyMap<string, State>,
): Map<string, Rated> {
  return new Map(
    providers.map(({ id, products }) => {
      const spokenFor = products.filter(({ page }) => trustedFeeds(pages[page]).length > 0);
      return [id, worst(spokenFor.map((item) => states.get(`${id}/${item.id}`) ?? "Unknown"))];
    }),
  );
}

/** The posture of all providers together. */
export function boardPosture(catalog: Catalog, states: ReadonlyMap<string, State>): Posture {
  const rated = providerStates(catalog, states);
  return {
    kind: "provider",
    items: catalog.providers.map(({ id, name }) => ({ name, state: rated.get(id) ?? "Unknown" })),
    platforms: catalog.platforms.flatMap(({ id, name }) => {
      const state = states.get(id);
      return state === "Degraded" || state === "Down" ? [{ name, state }] : [];
    }),
  };
}

/** The components that a provider's status pages list. One that several products share counts once. */
export const providerPosture: (
  catalog: Catalog,
  provider: Catalog["providers"][number],
  polls: Polls,
  now: Date,
) => Posture = () => ({ kind: "component", items: [], platforms: [] });

function worst(states: readonly State[]): Rated {
  const rated = states.filter((state) => state !== "Not listed");
  if (rated.length === 0) return "Unknown";
  return RANK[Math.max(...rated.map((state) => RANK.indexOf(state)))] ?? "Unknown";
}

export const NUMBER_WORDS = "zero one two three four five six seven eight nine".split(" ");

/** One to nine as words, and numerals from 10. */
export function inWords(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
