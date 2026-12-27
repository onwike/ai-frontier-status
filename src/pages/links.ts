import type { Catalog, Dependency } from "../domain/catalog.ts";

/** Something that products depend on. */
export interface Link {
  kind: "platform" | "product" | "other";
  name: string;
  /** Its entry in the catalog, or null when the catalog doesn't hold it. */
  reference: string | null;
  /** What a platform is used for, or null when products run on it. */
  purpose: string | null;
}

/** What the given products depend on, each thing once and in the order that the catalog lists it. */
export function linksOf(
  catalog: Catalog,
  products: readonly { dependsOn: readonly Dependency[] }[],
): Link[] {
  const known = entries(catalog);
  const links = new Map<string, Link>();
  for (const dependency of products.flatMap(({ dependsOn }) => dependsOn)) {
    for (const name of "on" in dependency ? dependency.on : [dependency.text]) {
      links.set(name, known.get(name) ?? { kind: "other", name, reference: null, purpose: null });
    }
  }
  return [...links.values()];
}

/** Every platform, part and product that a dependency can name. A part goes by its platform's name. */
function entries({ platforms, providers }: Catalog): Map<string, Link> {
  const links = [
    ...platforms.flatMap(({ id, name, purpose: main = null, parts }) => [
      { kind: "platform" as const, name, reference: id, purpose: main },
      ...parts.map(({ id: part, purpose = main }) => ({
        kind: "platform" as const,
        name,
        reference: `${id}/${part}`,
        purpose,
      })),
    ]),
    ...providers.flatMap(({ id, products }) =>
      products.map((product) => ({
        kind: "product" as const,
        name: product.name,
        reference: `${id}/${product.id}`,
        purpose: null,
      })),
    ),
  ];
  return new Map(links.map((link) => [link.reference, link]));
}
