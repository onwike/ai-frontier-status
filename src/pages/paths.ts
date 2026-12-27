import type { Catalog } from "../domain/catalog.ts";
import { PAGES } from "./frame.ts";

/** The path of every page on the site. */
export const pathsOf = ({ providers, platforms }: Catalog): string[] => [
  ...PAGES.map(({ href }) => href),
  ...providers.flatMap(({ id, products }) => [
    `/${id}`,
    ...products.map((product) => `/${id}/${product.id}`),
  ]),
  ...platforms.map(({ id }) => `/platforms/${id}`),
];
