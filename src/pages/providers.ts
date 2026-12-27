import type { Rated } from "../domain/posture.ts";
import type { PageData } from "./data.ts";
import type { ProductEntry } from "./products.ts";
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

export const providersPage: (data: PageData, reader: Reader) => ProvidersPage = () => ({
  intro: "",
  providers: [],
});
