import type { Catalog, StatusPage, Tracked } from "../domain/catalog.ts";
import { COPY } from "./copy.ts";
import type { PageData } from "./data.ts";
import { linksOf } from "./links.ts";
import { listed } from "./sentences.ts";
import type { Term, TextPage } from "./text-page.ts";
import { fullDateOf, type Reader } from "./time.ts";

const { name, lead, sources, rules, probes, figures, contact, retention } = COPY.data;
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
      ],
    },
    { id: "status-rules", heading: rules.heading, rules: rules.list },
    { id: "probe-classes", heading: probes.heading, rules: probes.list },
    {
      id: "figures",
      heading: figures.heading,
      rules: [...figures.list, ...originOf(data, reader)],
    },
    { id: "contact-pipeline", heading: contact.heading, rules: contact.list },
    { id: "retention", heading: retention.heading, text: retention.text },
  ],
});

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

/** A status page, the page that names it, and the incidents it keeps. */
function addressesOf({ url, namedBy, history }: StatusPage) {
  const address = url.replace(/^https:\/\/|\/$/g, "");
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
