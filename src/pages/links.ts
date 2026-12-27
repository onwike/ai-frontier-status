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
  const names = products
    .flatMap(({ dependsOn }) => dependsOn)
    .flatMap((dependency) => ("on" in dependency ? dependency.on : [dependency.text]));
  return linksTo(catalog, names);
}

/** The things that the given references name, each of them once. */
export function linksTo(catalog: Catalog, references: readonly string[]): Link[] {
  const known = entries(catalog);
  return [...new Set(references)].map(
    (name) => known.get(name) ?? { kind: "other", name, reference: null, purpose: null },
  );
}

/** The page of what a link names. A part has none of its own, so its platform's page stands in. */
export function pageOf({ kind, reference }: Link): string | null {
  if (reference === null) return null;
  return kind === "platform" ? `/platforms/${reference.split("/")[0] ?? ""}` : `/${reference}`;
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
