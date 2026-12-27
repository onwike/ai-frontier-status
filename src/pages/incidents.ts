import type { PageData } from "./data.ts";
import { DAY_MS, MINUTE_MS } from "./figures.ts";
import { listed } from "./sentences.ts";
import { dateAndTimeOf, dateOf, timeOf, type Reader } from "./time.ts";
import type { Trouble } from "./trouble.ts";

const DAYS = 30;

export interface IncidentEntry {
  id: string;
  worst: Trouble;
  title: string;
  /** Who had it, where a page is about more than one. */
  who: string;
  /** "Dec 15, 1:14 PM to 1:40 PM" */
  when: string;
  /** "26 min", or "Ongoing, 16 min" */
  length: string;
  notices: { title: string; steps: { time: string; text: string }[] }[];
}

const TITLES: Record<Trouble, string> = { Degraded: "Degraded performance", Down: "Outage" };

/**
 * The incidents of the last 30 days, the newest first. What began and ended at the same time for
 * several of the references is one entry.
 */
export function incidentsOf(
  { incidents }: PageData,
  references: readonly { reference: string; name: string }[],
  reader: Reader,
): IncidentEntry[] {
  const since = reader.now.getTime() - DAYS * DAY_MS;
  const names = new Map(references.map(({ reference, name }) => [reference, name]));
  const those = incidents.filter(
    ({ reference, closedAt }) =>
      names.has(reference) && (closedAt === null || new Date(closedAt).getTime() > since),
  );
  const groups = Map.groupBy(those, ({ openedAt, closedAt, worst }) =>
    [openedAt, closedAt, worst].join(" "),
  );
  return [...groups.values()]
    .flatMap((group) => {
      const [first] = group;
      if (first === undefined) return [];
      const who = [...names].filter(([one]) => group.some(({ reference }) => reference === one));
      return [{ ...first, who: who.map(([, name]) => name) }];
    })
    .toSorted((a, b) => b.openedAt.localeCompare(a.openedAt))
    .map(({ worst, openedAt, closedAt, who }) => {
      const from = new Date(openedAt);
      const to = closedAt === null ? null : new Date(closedAt);
      const length = lengthOf((to ?? reader.now).getTime() - from.getTime());
      return {
        id: "",
        notices: [],
        worst,
        title: TITLES[worst],
        who: names.size > 1 ? listed(who) : "",
        when: `${dateAndTimeOf(from, reader)}${to ? ` to ${endOf(from, to, reader)}` : ""}`,
        length: to ? length : `Ongoing, ${length}`,
      };
    });
}

/** The time alone when an incident ended on the day it began. */
const endOf = (from: Date, to: Date, reader: Reader): string =>
  dateOf(from, reader) === dateOf(to, reader) ? timeOf(to, reader) : dateAndTimeOf(to, reader);

/** "26 min", "3 h 20 min" or "6 d 20 h" */
export function lengthOf(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MINUTE_MS));
  const steps = [
    [Math.floor(minutes / (24 * 60)), "d"],
    [Math.floor(minutes / 60) % 24, "h"],
    [minutes % 60, "min"],
  ] as const;
  const first = steps.findIndex(([count]) => count > 0);
  return steps
    .slice(first, first + 2)
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${String(count)} ${unit}`)
    .join(" ");
}
