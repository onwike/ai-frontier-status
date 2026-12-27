import type { Rated } from "../domain/posture.ts";
import type { State } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import type { IncidentEntry } from "./incidents.ts";
import type { Month } from "./month.ts";
import type { ProbeCard } from "./probe-card.ts";
import type { Entry, Folded, ProductEntry } from "./products.ts";
import type { Reader } from "./time.ts";

/** The page about one provider, one of its products or one platform. */
export interface Detail {
  /** The pages above it, the nearest one last. */
  trail: readonly { href: string; name: string }[];
  /** "Provider", "Platform", or what a product is */
  kind: string;
  polled: { at: string; ago: string } | null;
  name: string;
  state: State;
  status: string;
  /** Which products are at risk, and from what. */
  risk: string;
  change: string;
  month: Month;
  /** All providers, or all platforms on the page of one of them. */
  index: { name: string; entries: readonly IndexEntry[] };
  products: readonly ProductEntry[];
  components: Folded<Omit<Entry, "href">>;
  probe: (ProbeCard & { product: { name: string; href: string } | null }) | null;
  incidents: Folded<IncidentEntry>;
  /** What it runs on, or who runs on it. */
  dependencies: {
    kind: string;
    text: string;
    /** The one that the page is about, in the middle of the others. */
    from: { code: string; platform: boolean };
    entries: readonly (Entry & { note: string; atRisk: boolean })[];
  } | null;
}

interface IndexEntry {
  href: string;
  code: string;
  name: string;
  state: Rated;
  /** What `aria-current` says: the page itself, or the provider of the product it's about. */
  current: "page" | "true" | null;
}

type PageOf<Names extends string[]> = (
  data: PageData,
  reader: Reader,
  ...names: Names
) => Detail | null;

export const providerPage: PageOf<[id: string]> = () => null;
export const productPage: PageOf<[provider: string, id: string]> = () => null;
export const platformPage: PageOf<[id: string]> = () => null;
