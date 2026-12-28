import { isFresh } from "../domain/freshness.ts";

/** The moment a page is for, and the time zone of its reader. */
export interface Reader {
  now: Date;
  zone: string;
}

/** Writes times in one form. The format stays until a reader has another zone. */
function inWords(options: Intl.DateTimeFormatOptions): (at: Date, reader: Reader) => string {
  let last: { zone: string; format: Intl.DateTimeFormat } | undefined;
  return (at, { zone }) => {
    if (last?.zone !== zone) {
      last = { zone, format: new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone }) };
    }
    // Some runtimes put a narrow space before AM and PM.
    return last.format.format(at).replaceAll("\u202f", " ");
  };
}

const TIME = { hour: "numeric", minute: "2-digit" } as const;
const DATE = { month: "short", day: "numeric" } as const;

/** "1:14 PM" */
export const timeOf = inWords(TIME);
/** "Dec 17" */
export const dateOf = inWords(DATE);
/** "Dec 17, 2026, 1:14 PM" */
export const fullTimeOf = inWords({ ...DATE, year: "numeric", ...TIME });
/** "Dec 17, 1:14 PM", and with its year when that isn't the present one */
export function dateAndTimeOf(at: Date, reader: Reader): string {
  const isThisYear = yearOf(at, reader) === yearOf(reader.now, reader);
  // Browsers differ in how they join a date and its time.
  return `${(isThisYear ? dateOf : fullDateOf)(at, reader)}, ${timeOf(at, reader)}`;
}
const yearOf = inWords({ year: "numeric" });
/** "Dec 17, 2026" */
export const fullDateOf = inWords({ ...DATE, year: "numeric" });
/** "Thu 1 PM" */
export const hourOf = inWords({ weekday: "short", hour: "numeric" });
/** "Dec 2026" */
export const monthOf = inWords({ month: "short", year: "numeric" });

const dayOf = inWords({ weekday: "long", month: "long", day: "numeric" });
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
  fullDateOf(at, reader) === fullDateOf(reader.now, reader);

/** "26 min", "3 h 20 min" or "6 d 20 h" */
export function lengthOf(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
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

/** "22 min", and "3 h 20 min" from two hours on */
export const ageText = (minutes: number, unit = "min"): string =>
  minutes < 120 ? `${String(minutes)} ${unit}` : lengthOf(minutes * 60_000);

/** "41 s ago", and "2 min ago" from the second minute on */
export function agoOf(at: Date, { now }: Reader): string {
  const seconds = Math.max(0, Math.round((now.getTime() - at.getTime()) / 1000));
  return seconds < 120 ? `${String(seconds)} s ago` : `${ageText(Math.floor(seconds / 60))} ago`;
}

/** "Live · last poll 41 s ago". A poll that is too old leaves out the first word. */
export function pollLine(
  polledAt: string,
  reader: Reader,
  live = isFresh(new Date(polledAt), reader.now),
): string {
  return `${live ? "Live · last" : "Last"} poll ${agoOf(new Date(polledAt), reader)}`;
}
