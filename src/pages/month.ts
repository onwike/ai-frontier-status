import { share } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { PageData } from "./data.ts";
import { HOUR_MS, MINUTE_MS, percent, recordOf, stretches, type Span } from "./figures.ts";
import { listed, plural } from "./sentences.ts";
import { dateOf, type Reader } from "./time.ts";

const DAYS = 30;
/** So many days have room above a date on the narrowest screen. */
const DATE_WIDTH = 5.8;
/** Where the middle of a date stands, in days. The first and the last one end with the row. */
const middleOf = (day: number): number =>
  Math.min(Math.max(day + 0.5, DATE_WIDTH / 2), DAYS - DATE_WIDTH / 2);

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
  /** Whether it has a reading. */
  isRead: boolean;
  /** The incidents that touch it, if it has a reading. */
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
  const spans = lastDays(reader);
  const days = spans.map((day): Day => {
    const isRead = record(day).known > 0;
    const during = isRead ? incidents.filter((one) => touches(one, day)) : [];
    return { date: dateOf(day.from, reader), isRead, incidents: during };
  });
  const from = spans[0]?.from ?? reader.now;
  const known = share(record({ from, to: reader.now }));
  const troubled = days.flatMap(({ date, incidents }, day) =>
    incidents.length > 0 ? [{ day, text: date }] : [],
  );
  const dates = troubled.reduce<(typeof troubled)[number][]>((kept, date) => {
    const last = kept.at(-1);
    if (last && middleOf(date.day) - middleOf(last.day) < DATE_WIDTH) return kept;
    return [...kept, date];
  }, []);
  return {
    availability: known === null ? COPY.noData : percent(known),
    days: days.map(stateOf),
    dates,
    text: textOf(days),
  };
}

function stateOf({ isRead, incidents }: Day): ReportedState | null {
  if (!isRead) return null;
  if (incidents.some(({ worst }) => worst === "Down")) return "Down";
  return incidents.length > 0 ? "Degraded" : "Operational";
}

/** Without an incident, the line gives the dates of the last days without a reading. */
function textOf(days: readonly Day[]): string {
  const troubled = days.filter(({ incidents }) => incidents.length > 0);
  if (troubled.length > 0) {
    const count = new Set(troubled.flatMap(({ incidents }) => incidents)).size;
    const dates = listed(troubled.map(({ date }) => date));
    return `${plural(count, ["Incident", "Incidents"])} on ${dates}.`;
  }
  const end = days.findLastIndex(({ isRead }) => !isRead);
  if (end === -1) return COPY.detail.noIncidents;
  const read = days.findLastIndex(({ isRead }, day) => isRead && day < end);
  const [from = "", to = "", after] = [read + 1, end, end + 1].map((day) => days[day]?.date);
  // The record began after the blank days.
  if (read === -1) return after === undefined ? COPY.noData : `No incidents since ${after}.`;
  if (after === undefined) return `No reading since ${from}.`;
  return from === to ? `No reading on ${to}.` : `No reading from ${from} to ${to}.`;
}

/**
 * The last 30 days from midnight to midnight, and today up to now. The first one begins where an
 * hour of the record does.
 */
export function lastDays(reader: Reader): Span[] {
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "short", timeZone: reader.zone });
  // Every time zone changes its date on a quarter of an hour.
  const quarters = stretches(reader, 15 * MINUTE_MS, (DAYS + 1) * 24 * 4);
  const days = Map.groupBy(quarters, ({ from }) => date.format(from));
  return [...days.values()].slice(-DAYS).flatMap((day, index) => {
    const first = index > 0 ? day[0] : day.find(({ from }) => from.getTime() % HOUR_MS === 0);
    const last = day.at(-1);
    return first && last ? [{ from: first.from, to: last.to }] : [];
  });
}

/** Whether an incident went on during a day. One that ends at midnight stays off the next day. */
export const touches = ({ openedAt, closedAt }: Incident, { from, to }: Span): boolean =>
  new Date(openedAt) < to && (closedAt === null || new Date(closedAt) > from);
