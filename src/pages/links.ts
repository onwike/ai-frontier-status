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
export const linksOf: (
  catalog: Catalog,
  products: readonly { dependsOn: readonly Dependency[] }[],
) => Link[] = () => [];
