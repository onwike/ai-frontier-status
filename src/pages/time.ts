import { isFresh } from "../domain/freshness.ts";

/** The moment a page is for, and the time zone of its reader. */
export interface Reader {
  now: Date;
  zone: string;
}

const inWords =
  (options: Intl.DateTimeFormatOptions) =>
  (at: Date, { zone }: Reader): string =>
    // Some runtimes put a narrow space before AM and PM.
    at.toLocaleString("en-US", { ...options, timeZone: zone }).replaceAll("\u202f", " ");

const TIME = { hour: "numeric", minute: "2-digit" } as const;
const DATE = { month: "short", day: "numeric" } as const;

/** "1:14 PM" */
export const timeOf = inWords(TIME);
/** "Dec 17" */
export const dateOf = inWords(DATE);
/** "Dec 17, 1:14 PM" */
export const dateAndTimeOf = inWords({ ...DATE, ...TIME });
/** "Dec 17, 2026, 1:14 PM" */
export const fullTimeOf = inWords({ ...DATE, year: "numeric", ...TIME });
/** "Thu 1 PM" */
export const hourOf = inWords({ weekday: "short", hour: "numeric" });
/** "Dec 2026" */
export const monthOf = inWords({ month: "short", year: "numeric" });

const dayOf = inWords({ weekday: "long", month: "long", day: "numeric" });
const clockOf = inWords({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** How many minutes the reader's clock has gone since midnight. */
export function minuteOfDay(at: Date, reader: Reader): number {
  const [hour = 0, minute = 0] = clockOf(at, reader).split(":").map(Number);
  return hour * 60 + minute;
}

const zonedTimeOf = inWords({ ...TIME, timeZoneName: "short" });

/** "Thursday, December 17 · 1:30 PM EST" */
export const momentOf = (reader: Reader): string =>
  `${dayOf(reader.now, reader)} · ${zonedTimeOf(reader.now, reader)}`;

/** "1:14 PM", or with its date when that isn't today. */
export const sinceOf = (at: Date, reader: Reader): string =>
  isToday(at, reader) ? timeOf(at, reader) : dateAndTimeOf(at, reader);

/** "1:14 PM today", or "Dec 3, 11:05 AM" */
export const whenOf = (at: Date, reader: Reader): string =>
  isToday(at, reader) ? `${timeOf(at, reader)} today` : dateAndTimeOf(at, reader);

/** "at 1:14 PM", or "Dec 3 at 11:05 AM" when that isn't today. */
export const atOf = (at: Date, reader: Reader): string =>
  `${isToday(at, reader) ? "" : `${dateOf(at, reader)} `}at ${timeOf(at, reader)}`;

const isToday = (at: Date, reader: Reader): boolean =>
  fullDate(at, reader) === fullDate(reader.now, reader);
const fullDate = inWords({ year: "numeric", month: "numeric", day: "numeric" });

/** "41 s ago", and "2 min ago" from the second minute on */
export function agoOf(at: Date, { now }: Reader): string {
  const seconds = Math.max(0, Math.round((now.getTime() - at.getTime()) / 1000));
  return seconds < 120 ? `${String(seconds)} s ago` : `${String(Math.floor(seconds / 60))} min ago`;
}

/** "Live · last poll 41 s ago". A poll that is too old leaves out the first word. */
export function pollLine(
  polledAt: string,
  reader: Reader,
  live = isFresh(new Date(polledAt), reader.now),
): string {
  return `${live ? "Live · last" : "Last"} poll ${agoOf(new Date(polledAt), reader)}`;
}
