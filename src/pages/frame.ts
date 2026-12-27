import type { Rated } from "../domain/posture.ts";
import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";

/** What surrounds the content of every page. */
export interface Frame {
  title: string;
  /** The time zone in which the page gives its times. */
  zone: string;
  description: string;
  /** "Live · last poll 41 s ago", and the time it counts from. */
  poll: { text: string; at: string | null };
  navigation: readonly { href: string; name: string; current: boolean }[];
  search: readonly {
    href: string;
    code: string;
    name: string;
    hint: string;
    state: Rated | null;
  }[];
  /** "Jane Doe builds and runs this board.", or nothing without a name. */
  builder: string;
  links: readonly { href: string; name: string }[];
  /** "Build 1a2b3c4" and "Last deploy Dec 17, 1:14 PM", once the site is deployed. */
  build: readonly string[];
}

/** Who runs the site. What is missing here stays off the pages. */
export interface Owner {
  name?: string;
  linkedin?: string;
  resume?: string;
}

/** The version that serves a page, as Cloudflare names it. */
export interface Version {
  tag: string;
  timestamp: string;
}

export const frameOf: (
  data: PageData,
  reader: Reader,
  site: { owner: Owner; version: Version | undefined },
  page: { path: string; name: string; description: string },
) => Frame = () => ({
  title: "",
  zone: "",
  description: "",
  poll: { text: "", at: null },
  navigation: [],
  search: [],
  builder: "",
  links: [],
  build: [],
});
