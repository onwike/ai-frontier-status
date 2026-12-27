import type { Board } from "../domain/board.ts";
import type { State } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import { linksOf, linksTo, pageOf, type Link } from "./links.ts";
import { probeLine } from "./probe-card.ts";
import type { Reader } from "./time.ts";

type Provider = PageData["catalog"]["providers"][number];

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

export const productsOf = (
  data: PageData,
  board: Board,
  { id, products }: Provider,
  reader: Reader,
): ProductEntry[] =>
  products.map((product) => {
    const reference = `${id}/${product.id}`;
    const reading = board.products.get(reference);
    return {
      name: product.name,
      kind: product.kind,
      state: reading?.state ?? "Unknown",
      href: `/${reference}`,
      atRisk: (reading?.atRiskFrom.length ?? 0) > 0,
      probe: probeLine(data, reference, reading?.probe ?? null, reader),
      components: componentList(reading?.components ?? []),
      dependsOn: entriesOf(board, linksOf(data.catalog, [product])),
      ownInfrastructure: product.hosting !== undefined,
    };
  });

export const entriesOf = (board: Board, links: readonly Link[]): Entry[] =>
  links.map((link) => ({
    name: link.name,
    state: stateOf(board, link.reference),
    href: pageOf(link),
  }));

const stateOf = ({ platforms, products }: Board, reference: string | null): State =>
  platforms.get(reference ?? "") ?? products.get(reference ?? "")?.state ?? "Unknown";

/** What puts products at risk. A platform in trouble counts once, with the worst of its parts. */
export function causesOf(
  { catalog }: PageData,
  board: Board,
  references: readonly string[],
): { name: string; state: "Degraded" | "Down" }[] {
  const causes = references.flatMap((reference) => board.products.get(reference)?.atRiskFrom ?? []);
  const states = new Map<string, "Degraded" | "Down">();
  for (const { name, reference } of linksTo(catalog, causes)) {
    const state = stateOf(board, reference);
    if (state === "Down" || states.get(name) !== "Down") {
      states.set(name, state === "Down" ? "Down" : "Degraded");
    }
  }
  return [...states].map(([name, state]) => ({ name, state }));
}

/** A list that shows its first entries, and the rest of them on request. */
export interface Folded<T> {
  shown: readonly T[];
  rest: readonly T[];
}

export function folded<T>(items: readonly T[], most: number): Folded<T> {
  // A single entry takes no more room than the line that would stand for it.
  const count = items.length <= most + 1 ? items.length : most;
  return { shown: items.slice(0, count), rest: items.slice(count) };
}

const SHOWN = 5;

/** The components of something, with all that are in trouble in view. */
export function componentList(
  components: readonly { name: string; state: State }[],
): ProductEntry["components"] {
  const place = ({ state }: { state: State }) =>
    state === "Down" ? 0 : state === "Degraded" ? 1 : 2;
  const ordered = components.toSorted((a, b) => place(a) - place(b));
  const troubled = ordered.filter((component) => place(component) < 2).length;
  return folded(ordered, Math.max(SHOWN, troubled));
}
