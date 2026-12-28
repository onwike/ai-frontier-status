import type { HistoryFormat } from "./feeds/notices.ts";
import type { FeedFormat } from "./feeds/readers.ts";

/** What the board covers: the providers with their products, and the platforms those run on. */
export interface Catalog {
  /** The status pages, under the keys that products and parts name them by. */
  pages: Readonly<Record<string, StatusPage>>;
  providers: readonly Provider[];
  platforms: readonly Platform[];
}

export interface StatusPage {
  url: string;
  /** The page on the provider's own domain that names this status page. */
  namedBy: Evidence | null;
  /** The feeds behind the page, the preferred one first. */
  feeds: readonly { format: FeedFormat; url: string }[];
  /** Where the page keeps what it wrote about its incidents. */
  history?: { format: HistoryFormat; url: string };
}

/** A page that backs a claim, and the day it was last read. */
export interface Evidence {
  url: string;
  checked: string;
}

interface Provider {
  id: string;
  name: string;
  /** Two letters that stand for the name where room is short. */
  code: string;
  /** The product whose probe is drawn beside the provider's name. */
  drawn?: string;
  products: readonly Product[];
}

interface Platform {
  id: string;
  name: string;
  code: string;
  /** What products use it for, unless they run on it. A part can have a purpose of its own. */
  purpose?: string;
  /** What products run on there, such as one region. */
  parts: readonly (Tracked & { purpose?: string })[];
  /** The id of the part that the whole platform stands on. The platform is down when that part is. */
  main?: string;
}

/** What has a state of its own on the board. */
export interface Tracked {
  id: string;
  name: string;
  /** The key of its status page. */
  page: string;
  /** Its components on that page. A product has none if the page doesn't list it or has no feed. */
  components: readonly Component[];
}

interface Product extends Tracked {
  /** What it is, such as "Consumer app". */
  kind: string;
  /** What it does and how people use it, and the pages of its provider behind that. */
  description?: { text: string; evidence: readonly Evidence[] };
  /** The public address that the board's own probes ask, without a key. */
  probe?: string;
  /** The provider limits public access to its endpoint, so it counts as Restricted without a probe. */
  restricted?: true;
  dependsOn: readonly Dependency[];
  /** A line on where the product runs, for a provider that hosts it itself. */
  hosting?: { text: string; evidence: Evidence | null };
}

/**
 * A component of a status page, bound by its id in the feed. The feeds of Azure and Meta have no ids,
 * so `id` holds the feed's own word there.
 */
export interface Component {
  id: string;
  name: string;
  /** The key of its own entry in `pages`, for a region that is read from more than one feed. */
  page?: string;
  /**
   * How much of the product stands on it. The product is down when a component that carries the whole
   * is down, or once all that carry a share are. Any other component only degrades the product.
   */
  carries?: "whole" | "share";
}

/**
 * What a product depends on: a platform ("aws"), one of its parts ("aws/us-east-1") or another product
 * ("openai/chatgpt"). A text names something that has no status page.
 */
export type Dependency = ({ on: readonly string[] } | { text: string }) & { evidence: Evidence };
