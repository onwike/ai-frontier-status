import type { Rated } from "../domain/posture.ts";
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

/** The pages that every page links to. */
const PAGES: readonly { href: string; name: string; code: string }[] = [
  { href: "/", name: COPY.liveBoard.name, code: "LB" },
];

export function frameOf(
  data: PageData,
  reader: Reader,
  site: { owner: Owner; version: Version | undefined },
  page: { path: string; name: string; description: string },
): Frame {
  const board = boardAt(data, reader.now);
  const providers = data.catalog.providers.map(({ id, code, name }) => {
    const state = board.providers.get(id) ?? "Unknown";
    return { href: `/${id}`, code, name, hint: state, state };
  });
  const pages = PAGES.filter(({ href }) => href !== "/");
  return {
    title: `${COPY.site}: ${page.name}`,
    zone: reader.zone,
    description: page.description,
    poll:
      data.polledAt === null ? null : { text: pollLine(data.polledAt, reader), at: data.polledAt },
    navigation: PAGES.map(({ href, name }) => ({ href, name, current: href === page.path })),
    search: [...providers, ...pages.map((one) => ({ ...one, hint: "Page", state: null }))],
    builder: site.owner.name ? COPY.builder(site.owner.name) : "",
    links: linksOf(site.owner),
    build: buildLines(site.version, reader),
  };
}

const linksOf = ({ linkedin, resume }: Owner): Frame["links"] => [
  ...PAGES.filter(({ href }) => href !== "/"),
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
