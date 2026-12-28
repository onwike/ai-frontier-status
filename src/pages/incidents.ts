import type { Trouble } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import { lastDays, touches } from "./month.ts";
import { listed } from "./sentences.ts";
import { dateAndTimeOf, dateOf, lengthOf, timeOf, type Reader } from "./time.ts";

export interface IncidentEntry {
  /** A name that stays the same for as long as the incident is on the page. */
  id: string;
  worst: Trouble;
  openedAt: string;
  closedAt: string | null;
  title: string;
  /** Who had it, where a page is about more than one. */
  who: string;
  /** "Dec 15, 1:14 PM to 1:40 PM" */
  when: string;
  /** "26 min", or "Ongoing, 16 min" */
  length: string;
  /** What the status page wrote about it. */
  notices: { title: string; steps: { time: string; text: string }[] }[];
}

const TITLES: Record<Trouble, string> = { Degraded: "Degraded performance", Down: "Outage" };

/**
 * The incidents of the last 30 days, the newest first. What began and ended at the same time for
 * several of the references is one entry, if the status page tells the same about them.
 */
export function incidentsOf(
  { incidents, notices }: PageData,
  references: readonly { reference: string; name: string }[],
  reader: Reader,
): IncidentEntry[] {
  const days = lastDays(reader);
  const names = new Map(references.map(({ reference, name }) => [reference, name]));
  const those = incidents.filter(
    (incident) => names.has(incident.reference) && days.some((day) => touches(incident, day)),
  );
  const groups = Map.groupBy(those, ({ openedAt, closedAt, worst, told }) =>
    JSON.stringify([openedAt, closedAt, worst, told]),
  );
  return [...groups.values()]
    .flatMap((group) => {
      const [first] = group;
      if (first === undefined) return [];
      const who = [...names].filter(([one]) => group.some(({ reference }) => reference === one));
      return [{ ...first, who: who.map(([, name]) => name) }];
    })
    .toSorted((a, b) => b.openedAt.localeCompare(a.openedAt))
    .map(({ reference, worst, openedAt, closedAt, told, who }) => {
      const from = new Date(openedAt);
      const to = closedAt === null ? null : new Date(closedAt);
      const length = lengthOf((to ?? reader.now).getTime() - from.getTime());
      return {
        id: `${reference.replace("/", "-")}-${openedAt.replace(/\D/g, "").slice(0, 12)}`,
        worst,
        openedAt,
        closedAt,
        title: told?.title || TITLES[worst],
        who: names.size > 1 ? listed(who) : "",
        when: `${dateAndTimeOf(from, reader)}${to ? ` to ${laterTime(from, to, reader)}` : ""}`,
        length: to ? length : `Ongoing, ${length}`,
        notices: (told?.notices ?? []).flatMap((key) => {
          const notice = notices[key];
          if (notice === undefined || notice.steps.length === 0) return [];
          const steps = notice.steps.map(({ at, text }) => ({
            time: laterTime(from, new Date(at), reader),
            text,
          }));
          return [{ title: notice.title, steps }];
        }),
      };
    });
}

/** The time alone on the day that the incident began, and with the date on any other day. */
const laterTime = (from: Date, at: Date, reader: Reader): string =>
  dateOf(from, reader) === dateOf(at, reader) ? timeOf(at, reader) : dateAndTimeOf(at, reader);
