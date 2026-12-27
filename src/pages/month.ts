import { share, type Measured } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { PageData } from "./data.ts";
import { MINUTE_MS, percent, recordOf, stretches, together, type Span } from "./figures.ts";
import { listed, plural } from "./sentences.ts";
import { dateOf, type Reader } from "./time.ts";

const DAYS = 30;
/** Fewer days than this between two dates, and they would touch. */
const DAYS_BETWEEN_DATES = 5;

/** The last 30 days, each a day in the reader's time zone. */
export interface Month {
  /** The share of the time in which the status page reported normal operation. */
  availability: string;
  /** The worst that was reported on each day, or null for a day without a reading. */
  days: readonly (ReportedState | null)[];
  /** The dates that stand below days with trouble. */
  dates: readonly { day: number; text: string }[];
  /** "Incidents on Nov 30, Dec 9 and Dec 15." */
  text: string;
}

type Incident = Pick<PageData["incidents"][number], "worst" | "openedAt" | "closedAt">;

interface Day {
  date: string;
  measured: Measured;
  /** The incidents that touch the day, if it has a reading. */
  incidents: readonly Incident[];
}

/** The last 30 days of one reference, with the incidents that its page lists. */
export function monthOf(
  data: PageData,
  reference: string,
  incidents: readonly Incident[],
  reader: Reader,
): Month {
  const record = recordOf(data, reference);
  const days = lastDays(reader).map((day): Day => {
    const measured = record(day);
    const during = measured.known > 0 ? incidents.filter((one) => touches(one, day)) : [];
    return { date: dateOf(day.from, reader), measured, incidents: during };
  });
  const known = share(together(days.map(({ measured }) => measured)));
  const troubled = days.flatMap(({ date, incidents }, day) =>
    incidents.length > 0 ? [{ day, text: date }] : [],
  );
  const dates = troubled.reduce<(typeof troubled)[number][]>((kept, date) => {
    const last = kept.at(-1);
    if (last && date.day - last.day < DAYS_BETWEEN_DATES) return kept;
    return [...kept, date];
  }, []);
  return {
    availability: known === null ? COPY.noData : percent(known),
    days: days.map(stateOf),
    dates,
    text: textOf(days),
  };
}

function stateOf({ measured, incidents }: Day): ReportedState | null {
  if (measured.known === 0) return null;
  if (incidents.some(({ worst }) => worst === "Down")) return "Down";
  return incidents.length > 0 ? "Degraded" : "Operational";
}

/** Without an incident, the line speaks for the days since the last one without a reading. */
function textOf(days: readonly Day[]): string {
  const troubled = days.filter(({ incidents }) => incidents.length > 0);
  if (troubled.length > 0) {
    const count = new Set(troubled.flatMap(({ incidents }) => incidents)).size;
    const dates = listed(troubled.map(({ date }) => date));
    return `${plural(count, ["Incident", "Incidents"])} on ${dates}.`;
  }
  const first = days.findLastIndex(({ measured }) => measured.known === 0) + 1;
  if (first === 0) return COPY.detail.noIncidents;
  const since = days[first];
  return since === undefined ? COPY.noData : `No incidents since ${since.date}.`;
}

/** The last 30 days from midnight to midnight, and today up to now. */
export function lastDays(reader: Reader): Span[] {
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "short", timeZone: reader.zone });
  // Every time zone changes its date on a quarter of an hour.
  const quarters = stretches(reader, 15 * MINUTE_MS, (DAYS + 1) * 24 * 4);
  const days = Map.groupBy(quarters, ({ from }) => date.format(from));
  return [...days.values()].slice(-DAYS).flatMap((day) => {
    const [first, last] = [day[0], day.at(-1)];
    return first && last ? [{ from: first.from, to: last.to }] : [];
  });
}

/** Whether an incident went on during a day. One that ends at midnight stays off the next day. */
export const touches = ({ openedAt, closedAt }: Incident, { from, to }: Span): boolean =>
  new Date(openedAt) < to && (closedAt === null || new Date(closedAt) > from);
