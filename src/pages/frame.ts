import type { State } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import { boardAt, type PageData } from "./data.ts";
import { dateAndTimeOf, pollLine, type Reader } from "./time.ts";

/** What surrounds the content of every page. */
export interface Frame {
  title: string;
  /** The time zone in which the page gives its times. */
  zone: string;
  description: string;
  /** "Live · last poll 41 s ago", and the time it counts from. */
  poll: { text: string; at: string } | null;
  navigation: readonly {
    href: string;
    name: string;
    /** What `aria-current` says: the page itself, or the one that this page belongs to. */
    current: "page" | "true" | null;
  }[];
  search: readonly {
    href: string;
    code: string;
    name: string;
    hint: string;
    state: State | null;
  }[];
  /** "Jane Doe builds and runs this board.", or nothing without a name. */
  builder: string;
  links: readonly { href: string; name: string }[];
  /** The pages that explain how the site handles what it knows. */
  documents: readonly { href: string; name: string }[];
  /** "Build 1a2b3c4" and "Last deploy Dec 17, 1:14 PM", once the site is deployed. */
  build: readonly string[];
}

/** Who runs the site. What is missing here stays off the pages. */
export interface Owner {
  name?: string;
  /** A paragraph about the owner, for the About page. */
  about?: string;
  linkedin?: string;
  resume?: string;
}

/** The version that serves a page, as Cloudflare names it. */
export interface Version {
  tag: string;
  timestamp: string;
}

/** A page and its place on the site. */
export interface Address {
  path: string;
  name: string;
  description: string;
  /** The page in the navigation that this one belongs to. */
  section?: string;
}

/** The pages of the site, and where every page links to them. */
export const PAGES: readonly {
  href: string;
  name: string;
  code: string;
  places: readonly ("bar" | "search" | "foot" | "documents")[];
}[] = [
  { href: "/", name: COPY.liveBoard.name, code: "LB", places: ["bar"] },
  { href: "/providers", name: COPY.providers.name, code: "PR", places: ["bar", "search"] },
  {
    href: "/engineering",
    name: COPY.engineering.name,
    code: "EN",
    places: ["bar", "search", "foot"],
  },
  { href: "/data", name: COPY.data.name, code: "DH", places: ["search", "documents"] },
  { href: "/about", name: COPY.about.name, code: "AB", places: ["bar", "search", "foot"] },
  { href: "/contact", name: COPY.contact.name, code: "CT", places: ["bar", "search", "foot"] },
];

const linked = (place: (typeof PAGES)[number]["places"][number]) =>
  PAGES.filter(({ places }) => places.includes(place));

export function frameOf(
  data: PageData,
  reader: Reader,
  site: { owner: Owner; version: Version | undefined },
  page: Address,
): Frame {
  return {
    title: `${COPY.site}: ${page.name}`,
    zone: reader.zone,
    description: page.description,
    poll:
      data.polledAt === null ? null : { text: pollLine(data.polledAt, reader), at: data.polledAt },
    navigation: linked("bar").map(({ href, name }) => ({
      href,
      name,
      current: href === page.path ? "page" : href === page.section ? "true" : null,
    })),
    search: everyPage(data, reader),
    builder: site.owner.name ? COPY.builder(site.owner.name) : "",
    links: [...linked("foot").map(({ href, name }) => ({ href, name })), ...profilesOf(site.owner)],
    documents: linked("documents").map(({ href, name }) => ({ href, name })),
    build: buildLines(site.version, reader),
  };
}

/** Every page of the site for the search, first the providers and the pages with a place in it. */
function everyPage(data: PageData, reader: Reader): Frame["search"] {
  const { providers, platforms } = data.catalog;
  const board = boardAt(data, reader.now);
  const pages = [...linked("search"), ...PAGES.filter(({ places }) => !places.includes("search"))];
  const entry = (path: string, code: string, name: string, state: State = "Unknown") => ({
    href: `/${path}`,
    code,
    name,
    hint: state,
    state,
  });
  return [
    ...providers.map(({ id, code, name }) => entry(id, code, name, board.providers.get(id))),
    ...pages.map(({ href, code, name }) => ({ href, code, name, hint: "Page", state: null })),
    ...providers.flatMap(({ id, code, name, products }) =>
      products.map((product) => {
        const reference = `${id}/${product.id}`;
        const { state } = board.products.get(reference) ?? {};
        return entry(reference, code, `${name} / ${product.name}`, state);
      }),
    ),
    ...platforms.map(({ id, code, name }) =>
      entry(`platforms/${id}`, code, name, board.platforms.get(id)),
    ),
  ];
}

/** Where the owner and the code can be found. */
export const profilesOf = ({ linkedin, resume }: Owner): Frame["links"] => [
  ...(linkedin ? [{ href: linkedin, name: "LinkedIn" }] : []),
  { href: "https://github.com/onwike", name: "GitHub" },
  ...(resume ? [{ href: resume, name: "Resume" }] : []),
  { href: "https://github.com/onwike/ai-frontier-status", name: "Source" },
];

function buildLines(version: Version | undefined, reader: Reader): string[] {
  if (version === undefined || version.tag === "") return [];
  const deployed = dateAndTimeOf(new Date(version.timestamp), reader);
  return [`Build ${version.tag}`, `Last deploy ${deployed}`];
}
