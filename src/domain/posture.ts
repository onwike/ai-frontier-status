import { cascades } from "./cascade.ts";
import type { Catalog } from "./catalog.ts";
import { ratedComponents, trustedFeeds, type Polls } from "./official.ts";
import { isTrouble, type State, type Trouble } from "./state.ts";

export interface Named {
  name: string;
  state: State;
}

/** From the state that counts least to the one that counts most. */
const RANK: readonly State[] = ["Not listed", "Operational", "Unknown", "Degraded", "Down"];

/** The state that counts most, or Unknown when there is none. */
export const worst = (states: readonly State[]): State =>
  RANK[Math.max(...states.map((state) => RANK.indexOf(state)))] ?? "Unknown";

/** The state of each provider: the worst one among the products that a status page speaks for. */
export function providerStates(
  { pages, providers }: Catalog,
  states: ReadonlyMap<string, State>,
): Map<string, State> {
  return new Map(
    providers.map(({ id, products }) => {
      const spokenFor = products.filter(({ page }) => trustedFeeds(pages[page]).length > 0);
      return [id, worst(spokenFor.map((item) => states.get(`${id}/${item.id}`) ?? "Unknown"))];
    }),
  );
}

/** A platform in trouble, and the providers in trouble that depend on what is wrong there. */
export interface Reach {
  platform: Troubled;
  providers: readonly Troubled[];
}

interface Troubled extends Named {
  id: string;
  state: Trouble;
}

/** Every platform in trouble, in the order of the catalog. */
export function reachesOf(catalog: Catalog, states: ReadonlyMap<string, State>): Reach[] {
  const rated = providerStates(catalog, states);
  const spreading = cascades(catalog, states);
  return catalog.platforms.flatMap(({ id, name }) => {
    const state = states.get(id);
    if (!isTrouble(state)) return [];
    const dependents = spreading
      .filter(({ cause }) => cause.startsWith(`${id}/`))
      .flatMap((cascade) => cascade.dependents)
      .filter((product) => isTrouble(states.get(product)));
    const providers = catalog.providers.flatMap((provider) => {
      const now = rated.get(provider.id);
      const reached = dependents.some((product) => product.startsWith(`${provider.id}/`));
      return reached && isTrouble(now)
        ? [{ id: provider.id, name: provider.name, state: now }]
        : [];
    });
    return [{ platform: { id, name, state }, providers }];
  });
}

/** Whether a platform's trouble reaches a provider. */
export const isReached = (reaches: readonly Reach[], platform: string, provider: string): boolean =>
  reaches.some(
    (reach) => reach.platform.id === platform && reach.providers.some(({ id }) => id === provider),
  );

/** What the headline is about: the platform that reaches the most providers, or null when none does. */
export function spreadOf(reaches: readonly Reach[]): Reach | null {
  const [widest] = reaches.toSorted((a, b) => b.providers.length - a.providers.length);
  return widest && widest.providers.length > 0 ? widest : null;
}

/** The components that a provider's status pages list. One that several products share counts once. */
export function componentsOf(
  { pages }: Catalog,
  { products }: Catalog["providers"][number],
  polls: Polls,
  now: Date,
): Named[] {
  const components = new Map<string, Named>();
  for (const product of products) {
    for (const { id, name, page, state } of ratedComponents(product, pages, polls, now)) {
      if (state !== "Not listed") components.set(`${page ?? product.page} ${id}`, { name, state });
    }
  }
  return [...components.values()];
}

/** This many names fit in a sentence. Beyond it, the sentence counts. */
export const MOST_NAMES = 3;

export const NUMBER_WORDS = "zero one two three four five six seven eight nine".split(" ");

/** One to nine as words, and numerals from 10. */
export function inWords(count: number): string {
  return NUMBER_WORDS[count] ?? count.toLocaleString("en-US");
}
