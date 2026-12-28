import type { Catalog } from "../domain/catalog.ts";
import {
  errorBudget,
  percentOf,
  pollTiming,
  pollWindow,
  readingsOf,
  TARGET_PERCENT,
  WINDOW_DAYS,
  type PollReadings,
  type PollTimes,
} from "../domain/reliability.ts";
import { STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import { SLOT_MS } from "../pages/data.ts";
import {
  ENGINEERING_KEY,
  type Accuracy,
  type EngineeringData,
  type Reliability,
} from "../pages/engineering-data.ts";
import { median } from "../pages/figures.ts";
import { accuracyOf } from "./accuracy.ts";
import { feedsOf } from "./gather.ts";
import { lastProcessorTime } from "./processor-time.ts";
import { lastRuns } from "./runs.ts";
import { gapsOf, lastReadTimes, withLastReadings, type Gap } from "./sources.ts";

const MINUTE_MS = 60_000;
const WINDOW_MS = WINDOW_DAYS * 24 * 60 * MINUTE_MS;

/**
 * Writes the board's records about itself into their entry. The figures of 30 days change once an hour,
 * the last readings, the alarms and the last runs every time.
 */
export async function publishEngineering(
  db: D1Database,
  pages: KVNamespace,
  catalog: Catalog,
  now: Date,
): Promise<void> {
  const { reliability, accuracy } = (await figuresOfThisHour(pages, now)) ?? {
    reliability: await reliabilityOf(db, catalog, now),
    accuracy: await accuracyOf(db, catalog, now),
  };
  const readAt = await lastReadTimes(db);
  const processor = await lastProcessorTime(db, now);
  const data: EngineeringData = {
    reliability: {
      ...reliability,
      sources: withLastReadings(reliability, catalog, readAt, now),
      alarms: await lastAlarms(db, now),
    },
    accuracy,
    ...(processor && { processor }),
    runs: await lastRuns(db, catalog, readAt, now),
  };
  await pages.put(ENGINEERING_KEY, JSON.stringify(data));
}

/** The figures of the last entry, or null once the hour is over or while there are none to read. */
async function figuresOfThisHour(
  pages: KVNamespace,
  now: Date,
): Promise<{ reliability: Required<Reliability>; accuracy: Accuracy } | null> {
  try {
    const last = await pages.get<EngineeringData>(ENGINEERING_KEY, "json");
    if (last === null) return null;
    const { reliability, accuracy } = last;
    const isOfThisHour = [reliability, accuracy].every(
      ({ computedAt }) => hourOf(computedAt) === hourOf(now.toISOString()),
    );
    return isOfThisHour && isWhole(reliability) ? { reliability, accuracy } : null;
  } catch (error) {
    console.error("The last records can't be read.", error);
    return null;
  }
}

/** Whether an entry has every figure. One from before a deploy can lack the sources. */
const isWhole = (reliability: Reliability): reliability is Required<Reliability> =>
  reliability.sources !== undefined;

const hourOf = (time: string): string => time.slice(0, 13);
const textOf = (ms: number): string => new Date(ms).toISOString();

async function reliabilityOf(
  db: D1Database,
  catalog: Catalog,
  now: Date,
): Promise<Omit<Reliability, "sources" | "alarms"> & { sources: Gap[] }> {
  const first = await db.prepare("SELECT min(scheduled_at) AS at FROM polls").first<string>("at");
  const window = pollWindow(Date.parse(first ?? now.toISOString()), now.getTime(), SLOT_MS);
  const feeds = feedsOf(catalog).map(({ url }) => url);
  const polls = await pollsIn(db, feeds, window);
  const { expected, late, missed, hours } = pollTiming(polls, window, SLOT_MS);
  const readings = readingsOf(feeds, polls, window, SLOT_MS);
  const typical = median(
    polls.flatMap(({ startedAt, finishedAt }) =>
      finishedAt === null ? [] : [finishedAt - startedAt],
    ),
  );
  const onTime = expected - late - missed;
  return {
    window: { days: WINDOW_DAYS, from: textOf(window.from), to: textOf(window.to) },
    computedAt: now.toISOString(),
    targetPercent: TARGET_PERCENT,
    polls: {
      everyMinutes: SLOT_MS / MINUTE_MS,
      expected,
      run: onTime + late,
      onTime,
      late,
      missed,
      onTimePercent: percentOf(onTime, expected, 1),
      typicalSeconds: typical === null ? null : Math.round(typical / 100) / 10,
    },
    errorBudget: {
      ...errorBudget(expected, late + missed),
      allowedInFullWindow: errorBudget(WINDOW_MS / SLOT_MS, 0).allowed,
    },
    hours: hours.map((hour) => ({ ...hour, from: textOf(hour.from) })),
    freshness: freshnessOf(polls, expected),
    readings: totalOf([...readings.values()]),
    sources: gapsOf(catalog, readings),
  };
}

interface PollRow extends PollTimes, PollReadings {
  freshMs: number | null;
}

async function pollsIn(
  db: D1Database,
  feeds: readonly string[],
  { from, to }: { from: number; to: number },
): Promise<PollRow[]> {
  const { results } = await db
    .prepare(
      `SELECT scheduled_at, started_at, finished_at, fresh_ms,
         (SELECT json_group_object(value, outcome) FROM json_each(?)
          LEFT JOIN gathers ON gathers.scheduled_at = polls.scheduled_at AND url = value
          WHERE outcome IS NOT 'read') AS unread
       FROM polls WHERE scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at`,
    )
    .bind(JSON.stringify(feeds), textOf(from), textOf(to))
    .all<{
      scheduled_at: string;
      started_at: string;
      finished_at: string | null;
      fresh_ms: number | null;
      unread: string;
    }>();
  return results.map(({ scheduled_at, started_at, finished_at, fresh_ms, unread }) => ({
    scheduledAt: Date.parse(scheduled_at),
    startedAt: Date.parse(started_at),
    finishedAt: finished_at === null ? null : Date.parse(finished_at),
    freshMs: fresh_ms,
    unread: JSON.parse(unread) as PollReadings["unread"],
  }));
}

/** Each poll answers for the time since the one before it, so the first of the window counts for none. */
function freshnessOf(polls: readonly PollRow[], expected: number): Reliability["freshness"] {
  const total = Math.max(0, expected - 1) * SLOT_MS;
  const fresh = polls.reduce((sum, { scheduledAt, freshMs }, index) => {
    const before = polls[index - 1]?.scheduledAt ?? scheduledAt;
    return sum + Math.min(freshMs ?? 0, scheduledAt - before);
  }, 0);
  return {
    underMinutes: STALE_AFTER_MINUTES,
    minutes: total / MINUTE_MS,
    freshMinutes: Math.floor(fresh / MINUTE_MS),
    percent: percentOf(fresh, total, 2),
  };
}

/** The readings of all feeds together. */
function totalOf(
  feeds: readonly { expected: number; read: number }[],
): Required<Reliability>["readings"] {
  const expected = feeds.reduce((sum, feed) => sum + feed.expected, 0);
  const read = feeds.reduce((sum, feed) => sum + feed.read, 0);
  return { expected, read, percent: percentOf(read, expected, 2) };
}

/** The alarms of the last 30 days on the board's own health, as in the email. */
async function lastAlarms(db: D1Database, now: Date): Promise<Reliability["alarms"]> {
  const { results } = await db
    .prepare(
      `SELECT kind, subject, raised_at AS raisedAt, cleared_at AS clearedAt FROM alarms
       WHERE kind <> 'missing component' AND (cleared_at IS NULL OR cleared_at >= ?)
       ORDER BY cleared_at IS NOT NULL, raised_at DESC, kind, subject`,
    )
    .bind(textOf(now.getTime() - WINDOW_MS))
    .all<Reliability["alarms"][number]>();
  return results;
}
