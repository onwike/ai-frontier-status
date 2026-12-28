import { STALE_AFTER_MINUTES } from "./freshness.ts";

/** The share of polls that should be on time, in percent. */
export const TARGET_PERCENT = 99.5;

/** The figures cover this many days. */
export const WINDOW_DAYS = 30;

/** The processor time that 99 of 100 runs of a job stay within, in milliseconds. */
export const PROCESSOR_BUDGET_MS = 1_000;

/** A poll that starts within this time after its scheduled one is on time once it finishes. */
const ON_TIME_MS = 60_000;
const HOUR_MS = 3_600_000;
const WINDOW_MS = WINDOW_DAYS * 24 * HOUR_MS;
const FIGURES_COUNT_MS = 2 * HOUR_MS;

/** When a poll was due, when it began and when it finished, in milliseconds. */
export interface PollTimes {
  scheduledAt: number;
  startedAt: number;
  finishedAt: number | null;
}

export interface Timing {
  expected: number;
  late: number;
  missed: number;
  /** The hours that had a late or a missed poll, the earliest first. */
  hours: readonly { from: number; late: number; missed: number }[];
}

/** The last 30 days, or less while the first poll is younger. It ends with the poll before the latest. */
export function pollWindow(
  first: number,
  now: number,
  every: number,
): { from: number; to: number } {
  const slot = (at: number) => at * every;
  return {
    from: slot(Math.max(Math.ceil((now - WINDOW_MS) / every), Math.floor(first / every))),
    to: slot(Math.floor(now / every)),
  };
}

/** A stretch without a poll in which the readings of the last one were too old. */
export interface Silence {
  /** When the last poll before it was due. */
  after: number;
  /** How many polls were due while the readings were too old. */
  slots: number;
}

/** The silences between two times, given when the finished polls were due, the earliest first. */
export function silencesIn(
  polls: readonly number[],
  { from, to }: { from: number; to: number },
  every: number,
): Silence[] {
  return polls.flatMap((after, index) => {
    const next = polls[index + 1] ?? to;
    const stale = Math.max(from, after + STALE_AFTER_MINUTES * 60_000 + every);
    return stale < next ? [{ after, slots: (next - stale) / every }] : [];
  });
}

/** Holds the polls against the schedule, which has one for every step between the two times. */
export function pollTiming(
  polls: readonly PollTimes[],
  { from, to }: { from: number; to: number },
  every: number,
): Timing {
  const ran = new Map(polls.map((poll) => [Math.floor(poll.scheduledAt / every), poll]));
  const hours = new Map<number, { from: number; late: number; missed: number }>();
  for (let due = from; due < to; due += every) {
    const outcome = outcomeOf(ran.get(due / every));
    if (outcome === "on time") continue;
    const hour = Math.floor(due / HOUR_MS) * HOUR_MS;
    const counts = hours.get(hour) ?? { from: hour, late: 0, missed: 0 };
    hours.set(hour, { ...counts, [outcome]: counts[outcome] + 1 });
  }
  const troubled = [...hours.values()];
  return {
    expected: Math.max(0, to - from) / every,
    late: troubled.reduce((sum, { late }) => sum + late, 0),
    missed: troubled.reduce((sum, { missed }) => sum + missed, 0),
    hours: troubled,
  };
}

/** A poll that left no record or never finished is missed. */
function outcomeOf(poll: PollTimes | undefined): "on time" | "late" | "missed" {
  if (!poll || poll.finishedAt === null) return "missed";
  return poll.startedAt - poll.scheduledAt <= ON_TIME_MS ? "on time" : "late";
}

/** When a poll was due and when it began, and the feeds that it has no good reading of. */
export interface PollReadings extends Pick<PollTimes, "scheduledAt" | "startedAt"> {
  /** The outcome for each of these feeds, or null without an entry. */
  unread: Readonly<Record<string, string | null>>;
}

export interface FeedReadings {
  /** The feed counts from this time on. */
  since: number;
  expected: number;
  read: number;
  /** The longest time without a good reading, in milliseconds. */
  longestGap: number;
}

/**
 * The readings expected of each feed within the window, and those that came. A poll that never ran
 * expects them too. A feed counts from its first entry on, and from the start when the first poll has one.
 * The time before its first reading and after its last one is a gap like the time between two.
 */
export function readingsOf(
  feeds: readonly string[],
  polls: readonly PollReadings[],
  { from, to }: { from: number; to: number },
  every: number,
): Map<string, FeedReadings> {
  const isAsked = ({ unread }: PollReadings, feed: string) => unread[feed] !== null;
  // A poll without any entry is like one that never ran.
  const ran = polls.filter((poll) => feeds.some((feed) => isAsked(poll, feed)));
  return new Map(
    feeds.map((feed) => {
      const first = ran.findIndex((poll) => isAsked(poll, feed));
      const since = first === 0 ? from : (ran[first]?.scheduledAt ?? to);
      const read = ran.filter(({ unread }) => unread[feed] === undefined);
      // A poll can begin after the next ones.
      const readAt = read.map(({ startedAt }) => startedAt).toSorted((one, other) => one - other);
      const times = [since, ...readAt, to];
      const gaps = times.map((time, index) => time - (times[index - 1] ?? time));
      const expected = (to - since) / every;
      return [feed, { since, expected, read: read.length, longestGap: Math.max(...gaps) }];
    }),
  );
}

/**
 * How many late and missed polls the target allows, and whether there were more. The budget starts
 * once the polls are enough to allow one.
 */
export function errorBudget(
  expected: number,
  used: number,
): { allowed: number; used: number; spent: boolean } {
  const allowed = Math.floor((expected * (100 - TARGET_PERCENT)) / 100);
  return { allowed, used, spent: allowed > 0 && used > allowed };
}

/** Whether figures from that time still count. They change once an hour. */
export const isUpToDate = (computedAt: string, now: Date): boolean =>
  now.getTime() - Date.parse(computedAt) <= FIGURES_COUNT_MS;

/** A share in percent, rounded down, or null without anything to share. */
export function percentOf(part: number, whole: number, decimals: number): number | null {
  const scale = 10 ** decimals;
  return whole === 0 ? null : Math.floor((part * 100 * scale) / whole) / scale;
}
