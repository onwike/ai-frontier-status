import type { Rated } from "../domain/posture.ts";
import { inWords, NUMBER_WORDS } from "../domain/posture.ts";
import { COPY } from "./copy.ts";
import { boardAt, type PageData } from "./data.ts";
import { productsOf, type ProductEntry } from "./products.ts";
import { capitalized, listed, plural } from "./sentences.ts";
import type { Reader } from "./time.ts";

/** The list of all providers with their products. */
export interface ProvidersPage {
  intro: string;
  providers: readonly {
    id: string;
    code: string;
    name: string;
    state: Rated;
    /** "3 products" */
    count: string;
    products: readonly (Pick<ProductEntry, "name" | "state" | "href" | "kind" | "atRisk"> & {
      /** "Depends on AWS and Google Cloud", or "Own infrastructure" */
      dependsOn: string;
    })[];
  }[];
}

export function providersPage(data: PageData, reader: Reader): ProvidersPage {
  const board = boardAt(data, reader.now);
  const providers = data.catalog.providers.map((provider) => ({
    id: provider.id,
    code: provider.code,
    name: provider.name,
    state: board.providers.get(provider.id) ?? "Unknown",
    count: products(provider.products.length),
    products: productsOf(data, board, provider, reader).map((product) => ({
      ...product,
      dependsOn: dependsOn(product),
    })),
  }));
  const total = providers.reduce((sum, provider) => sum + provider.products.length, 0);
  return { intro: introOf(providers.length, total), providers };
}

const products = (count: number): string =>
  `${String(count)} ${plural(count, ["product", "products"])}`;

function dependsOn({ dependsOn: entries, ownInfrastructure }: ProductEntry): string {
  if (entries.length > 0) return `${COPY.dependsOn} ${listed(entries.map(({ name }) => name))}`;
  return ownInfrastructure ? COPY.ownInfrastructure : "";
}

/** Both counts are words, or both are numerals once one of them has no word. */
function introOf(providers: number, total: number): string {
  const write = Math.max(providers, total) < NUMBER_WORDS.length ? inWords : String;
  const counts = [
    `${write(providers)} ${plural(providers, ["provider", "providers"])}`,
    `${write(total)} ${plural(total, ["product", "products"])}`,
  ];
  return `${capitalized(listed(counts))}, each with its own status and dependencies.`;
}
