import { cascades } from "./cascade.ts";
import type { Catalog } from "./catalog.ts";
import { officialStates, ratedComponents, trustedFeeds, type Polls } from "./official.ts";
import { isTrouble, type State, type Trouble } from "./state.ts";

export interface Named {
  name: string;
  state: State;
}

/** What a summary may speak about: the providers, or the components of one provider. */
export interface Posture {
  kind: "provider" | "component";
  items: readonly Named[];
  /** The platforms in trouble that the headline doesn't name. */
  platforms: readonly Named[];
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

/**
 * What the headline says about a platform: the one that the most providers with degraded performance
 * depend on, and these providers. Null while a platform in trouble has none of them.
 */
export function spreadOf(reaches: readonly Reach[]): Reach | null {
  const [widest] = reaches
    .map(({ platform, providers }) => ({
      platform,
      providers: providers.filter(({ state }) => state === "Degraded"),
    }))
    .toSorted((a, b) => b.providers.length - a.providers.length);
  return widest && widest.providers.length > 0 ? widest : null;
}

/** The platforms in trouble that the headline doesn't name. */
function othersOf(reaches: readonly Reach[]): Named[] {
  const named = spreadOf(reaches)?.platform;
  return reaches
    .filter(({ platform }) => platform !== named)
    .map(({ platform: { name, state } }) => ({ name, state }));
}

/** The board's posture under "board", and each provider's under its id. One without items has none. */
export function postures(catalog: Catalog, polls: Polls, now: Date): Map<string, Posture> {
  const board = boardPosture(catalog, officialStates(catalog, polls, now));
  const providers = catalog.providers.map(
    (provider) => [provider.id, providerPosture(catalog, provider, polls, now)] as const,
  );
  return new Map(
    [["board", board] as const, ...providers].filter(([, { items }]) => items.length > 0),
  );
}

/** The posture of all providers together. */
export function boardPosture(catalog: Catalog, states: ReadonlyMap<string, State>): Posture {
  const rated = providerStates(catalog, states);
  return {
    kind: "provider",
    items: catalog.providers.map(({ id, name }) => ({ name, state: rated.get(id) ?? "Unknown" })),
    platforms: othersOf(reachesOf(catalog, states)),
  };
}

/** The components that a provider's status pages list. One that several products share counts once. */
export function providerPosture(
  { pages }: Catalog,
  { products }: Catalog["providers"][number],
  polls: Polls,
  now: Date,
): Posture {
  const components = new Map<string, Named>();
  for (const product of products) {
    for (const { id, name, page, state } of ratedComponents(product, pages, polls, now)) {
      if (state !== "Not listed") components.set(`${page ?? product.page} ${id}`, { name, state });
    }
  }
  return { kind: "component", items: [...components.values()], platforms: [] };
}

/** This many names fit in a sentence. Beyond it, the sentence counts. */
export const MOST_NAMES = 3;

export const NUMBER_WORDS = "zero one two three four five six seven eight nine".split(" ");

/** One to nine as words, and numerals from 10. */
export function inWords(count: number): string {
  return NUMBER_WORDS[count] ?? count.toLocaleString("en-US");
}
