import type { Catalog } from "../domain/catalog.ts";
import { COPY } from "./copy.ts";
import { recordAt, type Reliability } from "./engineering-data.ts";
import type { Figure } from "./engineering.ts";
import { capitalized } from "./sentences.ts";
import { dateAndTimeOf, type Reader } from "./time.ts";

/** One of the board's own alarms. Its subject is empty when the site has no name for it. */
export interface Alarm {
  kind: string;
  subject: string;
  raised: Figure;
  cleared: string;
}

const { reliability: LINES } = COPY.engineering;

/** The board's own alarms in the words of the site. Those that read the same stand there once. */
export function alarmsOf(
  alarms: Reliability["alarms"],
  catalog: Catalog,
  reader: Reader,
): readonly Alarm[] {
  const names = subjectsIn(catalog);
  const rows = alarms.map(({ kind, subject, raisedAt, clearedAt }) => ({
    kind: capitalized(kind),
    subject: names.get(subject) ?? "",
    raised: { text: dateAndTimeOf(new Date(raisedAt), reader), source: recordAt("reliability") },
    cleared: clearedAt === null ? LINES.open : dateAndTimeOf(new Date(clearedAt), reader),
  }));
  return [...new Map(rows.map((row) => [JSON.stringify(row), row])).values()];
}

/** The names of the jobs, and those of the status pages by each address that the board reads. */
export function subjectsIn({ pages, providers, platforms }: Catalog): ReadonlyMap<string, string> {
  // A page that a provider shares with a platform goes by the name of the platform.
  const owners = [
    ...providers.map(({ name, products }) => ({ name, items: products })),
    ...platforms.map(({ name, parts }) => ({ name, items: parts })),
  ];
  const addresses = owners.flatMap(({ name, items }) =>
    items
      .flatMap(({ page, components }) => [page, ...components.flatMap((one) => one.page ?? [])])
      .flatMap((key) => pages[key] ?? [])
      .flatMap((page) => [page, ...page.feeds, ...(page.history ? [page.history] : [])])
      .map(({ url }) => [url, name] as const),
  );
  return new Map([...Object.entries(LINES.jobs), ...addresses]);
}
