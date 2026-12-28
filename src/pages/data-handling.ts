import type { Catalog, StatusPage, Tracked } from "../domain/catalog.ts";
import { COPY } from "./copy.ts";
import type { PageData } from "./data.ts";
import { recordAt, RECORDS } from "./engineering-data.ts";
import { linksOf } from "./links.ts";
import { listed } from "./sentences.ts";
import type { Term, TextPage } from "./text-page.ts";
import { fullDateOf, type Reader } from "./time.ts";

const { name, lead, sources, rules, probes, requests, figures, contact, retention } = COPY.data;
const PLATFORMS: Readonly<Record<string, string>> = sources.platforms;

/** Where the data comes from and how the board reads it. */
export const dataHandling = (data: PageData, reader: Reader): TextPage => ({
  name,
  lead,
  sections: [
    {
      id: "sources",
      heading: sources.heading,
      text: sources.text,
      lists: [
        { terms: feedsOf(data.catalog) },
        { terms: pagesOf(data.catalog) },
        { terms: needsOf(data.catalog) },
        { heading: sources.probed, terms: probedBy(data.catalog) },
        { heading: sources.own, terms: ownData(data) },
      ],
    },
    { id: "status-rules", heading: rules.heading, rules: rules.list },
    { id: "probe-classes", heading: probes.heading, rules: probes.list },
    ...(hasRequests(data) ? [{ id: "real-requests", ...requests }] : []),
    {
      id: "figures",
      heading: figures.heading,
      rules: [
        ...figures.list,
        ...(hasRequests(data) ? [figures.requests] : []),
        ...originOf(data, reader),
      ],
    },
    { id: "contact-pipeline", heading: contact.heading, rules: contact.list },
    { id: "retention", heading: retention.heading, text: retention.text },
  ],
});

const hasRequests = ({ requests }: PageData): boolean => Object.keys(requests ?? {}).length > 0;

/** Where the figures from before the board's first poll come from, while the charts hold some. */
function originOf({ catalog, began }: PageData, reader: Reader): string[] {
  if (!began) return [];
  const others = [...catalog.providers, ...catalog.platforms]
    .filter(({ id }) => began.first.includes(id))
    .map(({ name }) => name);
  return [figures.origin(fullDateOf(new Date(began.at), reader), listed(others))];
}

/** What the board reads from each platform. */
const feedsOf = ({ platforms }: Catalog): Term[] =>
  platforms.flatMap(({ id, name }) => {
    const text = PLATFORMS[id];
    return text === undefined ? [] : [{ name, text }];
  });

/** The official status pages of the providers and the platforms. */
const pagesOf = ({ pages, providers, platforms }: Catalog): Term[] => [
  ...providers.flatMap(({ name, products }) => termsOf(pages, name, products)),
  ...platforms.flatMap(({ name, parts }) => termsOf(pages, name, parts)),
];

/** One entry for each status page. If there are several, each names what is on it too. */
function termsOf(pages: Catalog["pages"], owner: string, items: readonly Tracked[]): Term[] {
  const groups = [...Map.groupBy(items, ({ page }) => pages[page]?.url).values()];
  return groups.map((group) => ({
    name: groups.length === 1 ? owner : `${owner} / ${listed(group.map(({ name }) => name))}`,
    links: group
      .slice(0, 1)
      .flatMap(({ page }) => pages[page] ?? [])
      .flatMap(addressesOf),
  }));
}

const plain = (url: string): string => url.replace(/^https:\/\/|\/$/g, "");

/** A status page, the page that names it, and the incidents it keeps. */
function addressesOf({ url, namedBy, history }: StatusPage) {
  const address = plain(url);
  return [
    { href: url, name: address },
    ...(namedBy ? [{ href: namedBy.url, name: sources.evidence, about: address }] : []),
    ...(history ? [{ href: history.url, name: sources.history, about: address }] : []),
  ];
}

/** What each product depends on, with the source of that. */
const needsOf = (catalog: Catalog): Term[] =>
  catalog.providers.flatMap((provider) =>
    provider.products.flatMap((product) =>
      product.dependsOn.map((dependency) => {
        const name = `${provider.name} / ${product.name}`;
        const names = linksOf(catalog, [{ dependsOn: [dependency] }]).map((link) => link.name);
        return {
          name,
          text: `${COPY.dependsOn} ${listed(names)}.`,
          links: [{ href: dependency.evidence.url, name: sources.evidence, about: name }],
        };
      }),
    ),
  );

/** The address that the probe of each product asks. */
const probedBy = ({ providers }: Catalog): Term[] =>
  providers.flatMap((provider) =>
    provider.products.flatMap(({ name, probe }) =>
      probe === undefined
        ? []
        : [{ name: `${provider.name} / ${name}`, links: [{ href: probe, name: plain(probe) }] }],
    ),
  );

/** The addresses that give the board's data as JSON, under the page that each one stands behind. */
function ownData({ polledAt }: PageData): Term[] {
  // A snapshot needs a time in its address.
  const last = polledAt && `/api/snapshot?at=${String(Math.floor(Date.parse(polledAt) / 1000))}`;
  const board = ["/api/status", "/api/incidents", ...(last ? [last] : [])];
  return [
    { name: COPY.liveBoard.name, links: board.map(linkTo) },
    { name: COPY.engineering.name, links: RECORDS.map(recordAt).map(linkTo) },
  ];
}

const linkTo = (href: string) => ({ href, name: href.replace(/\?.*/, "") });
