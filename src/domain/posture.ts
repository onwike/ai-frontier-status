import type { Catalog, StatusPage } from "./catalog.ts";
import type { State } from "./state.ts";

export type Rated = "Operational" | "Unknown" | "Degraded" | "Down";

export interface Named {
  name: string;
  state: Rated;
}

/** What a summary may speak about: the providers, or the products of one provider. */
export interface Posture {
  kind: "provider" | "product";
  items: readonly Named[];
  /** The platforms in trouble. */
  platforms: readonly Named[];
}

/** From the best state to the worst. */
const RANK: readonly Rated[] = ["Operational", "Unknown", "Degraded", "Down"];

/** The state of each provider: the worst one among the products that a status page speaks for. */
export function providerStates(
  catalog: Catalog,
  states: ReadonlyMap<string, State>,
): Map<string, Rated> {
  return new Map(
    catalog.providers.map((provider) => [
      provider.id,
      worst(ratedProducts(catalog, provider, states)),
    ]),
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

export function providerPosture(
  catalog: Catalog,
  provider: Catalog["providers"][number],
  states: ReadonlyMap<string, State>,
): Posture {
  return { kind: "product", items: ratedProducts(catalog, provider, states), platforms: [] };
}

/** The products that an official status page speaks for. */
function ratedProducts(
  { pages }: Catalog,
  { id: provider, products }: Catalog["providers"][number],
  states: ReadonlyMap<string, State>,
): Named[] {
  return products.flatMap(({ id, name, page }) => {
    const state = states.get(`${provider}/${id}`) ?? "Unknown";
    return state === "Not listed" || !hasFeed(pages[page]) ? [] : [{ name, state }];
  });
}

const hasFeed = (page: StatusPage | undefined): boolean => (page?.feeds.length ?? 0) > 0;

function worst(items: readonly Named[]): Rated {
  if (items.length === 0) return "Unknown";
  return RANK[Math.max(...items.map(({ state }) => RANK.indexOf(state)))] ?? "Unknown";
}

/** The posture in at most two sentences, for when no checked summary is there. */
export function plainSummary({ kind, items }: Posture): string {
  const named = (state: Rated) => items.filter((item) => item.state === state);
  const normal = named("Operational");
  const unknown = named("Unknown");
  const total = items.length;
  if (normal.length === total && total > 1)
    return `All ${inWords(total)} ${kind}s report normal operation.`;
  const down =
    kind === "provider" ? ["reports an outage", "report outages"] : ["is down", "are down"];
  const trouble = [
    clause(named("Down"), down),
    clause(named("Degraded"), ["reports degraded performance", "report degraded performance"]),
    unknown.length > 0 ? `the status of ${listed(unknown.map(({ name }) => name))} is Unknown` : "",
  ].filter((text) => text !== "");
  const reports = ["reports normal operation", "report normal operation"];
  const rest =
    kind === "provider" || total === 1
      ? clause(normal, reports)
      : normal.length === 0
        ? ""
        : `${capitalized(inWords(normal.length))} of ${inWords(total)} products ${plural(normal.length, reports)}`;
  return [listed(trouble), rest]
    .filter((text) => text !== "")
    .map((text) => `${text.replace(/^the /, "The ")}.`)
    .join(" ");
}

const clause = (items: readonly Named[], verbs: readonly string[]): string =>
  items.length === 0
    ? ""
    : `${listed(items.map(({ name }) => name))} ${plural(items.length, verbs)}`;

const plural = (count: number, [one = "", many = ""]: readonly string[]): string =>
  count === 1 ? one : many;

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

export const NUMBER_WORDS = "zero one two three four five six seven eight nine".split(" ");

/** One to nine as words, and numerals from 10. */
export function inWords(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
