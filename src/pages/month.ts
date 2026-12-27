import { share } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { PageData } from "./data.ts";
import { HOUR_MS, MINUTE_MS, percent } from "./figures.ts";
import { listed } from "./sentences.ts";
import { dateOf, minuteOfDay, type Reader } from "./time.ts";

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

export function monthOf(data: PageData, reference: string, reader: Reader): Month {
  const figures = data.months[reference];
  const known = figures ? share(figures) : null;
  const incidents = data.incidents.filter((incident) => incident.reference === reference);
  const days = lastDays(reader).map(({ from, to }) => {
    const during = incidents.filter(
      ({ openedAt, closedAt }) =>
        new Date(openedAt) < to && (closedAt === null || new Date(closedAt) > from),
    );
    const noon = new Date(from.getTime() + 12 * HOUR_MS);
    return { from, state: worstOf(during) ?? stateWithout(figures?.silent, noon) };
  });
  const troubled = days.flatMap(({ from, state }, day) =>
    state === null || state === "Operational" ? [] : [{ day, text: dateOf(from, reader) }],
  );
  const dates = troubled.reduce<(typeof troubled)[number][]>((kept, date) => {
    const last = kept.at(-1);
    if (last && date.day - last.day < DAYS_BETWEEN_DATES) return kept;
    return [...kept, date];
  }, []);
  return {
    availability: known === null ? COPY.noData : percent(known),
    days: days.map(({ state }) => state),
    dates,
    text: textOf(
      troubled.map(({ text }) => text),
      known,
    ),
  };
}

function worstOf(incidents: PageData["incidents"]): ReportedState | null {
  if (incidents.some(({ worst }) => worst === "Down")) return "Down";
  return incidents.length > 0 ? "Degraded" : null;
}

/** The state of a day without an incident. The days without a reading count from midnight UTC. */
const stateWithout = (silent: readonly string[] | undefined, at: Date): ReportedState | null =>
  silent === undefined || silent.includes(at.toISOString().slice(0, 10)) ? null : "Operational";

function textOf(dates: readonly string[], known: number | null): string {
  if (dates.length > 0) return `Incidents on ${listed(dates)}.`;
  return known === null ? COPY.noData : COPY.detail.noIncidents;
}

/** The last days with today as the last one, from midnight to midnight. */
export function lastDays(reader: Reader): { from: Date; to: Date }[] {
  const days: { from: Date; to: Date }[] = [];
  let to = reader.now;
  while (days.length < DAYS) {
    const from = midnightBefore(to, reader);
    days.unshift({ from, to });
    to = from;
  }
  return days;
}

/** The last midnight before the given time. A clock that was put forward or back since then counts. */
function midnightBefore(at: Date, reader: Reader): Date {
  const minute = Math.ceil(at.getTime() / MINUTE_MS) - 1;
  const guess = minute - minuteOfDay(new Date(minute * MINUTE_MS), reader);
  const off = minuteOfDay(new Date(guess * MINUTE_MS), reader);
  return new Date((guess - (off > 12 * 60 ? off - 24 * 60 : off)) * MINUTE_MS);
}
