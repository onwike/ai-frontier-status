import type { Catalog } from "../domain/catalog.ts";
import { isFresh } from "../domain/freshness.ts";
import type { Polls } from "../domain/official.ts";
import { feedsOf } from "./gather.ts";
import { LOG_JOBS, overdueJobs } from "./jobs.ts";
import { historiesOf, lastReads } from "./notices.ts";
import { slowJobs } from "./processor-time.ts";
import { lastReadings } from "./store.ts";

export interface Alarm {
  kind: "overdue job" | "slow job" | "missing source" | "stale source" | "missing component";
  /** The job's name, the feed's address, or the component's name with its page. */
  subject: string;
}

/** The polls of the last hour as far as they asked a feed. */
export interface Asked {
  first: Date;
  last: Date;
}

const ASKED_WITHIN_MS = 3_600_000;
/** What the status pages wrote about their incidents is due once a day, and an hour is left for it. */
const HISTORY_FRESH_MS = 25 * 3_600_000;

/**
 * What is wrong with the sources, given the last finished poll and when each feed was asked. A feed
 * without an entry in the last hour counts from its last good reading.
 */
export function sourceAlarms(
  catalog: Catalog,
  lastPoll: Date,
  asked: ReadonlyMap<string, Asked>,
  polls: Polls,
  now: Date,
): Alarm[] {
  const feeds = feedsOf(catalog).flatMap(({ url }) => {
    const readAt = polls.get(url)?.readAt;
    const times = asked.get(url) ?? (readAt && { first: readAt, last: readAt });
    return times ? [{ url, ...times }] : [];
  });
  return [
    ...feeds
      .filter(({ last }) => last < lastPoll)
      .map(({ url }): Alarm => ({ kind: "missing source", subject: url })),
    ...feeds
      .filter(({ url, first }) => !isFresh(polls.get(url)?.readAt ?? first, now))
      .map(({ url }): Alarm => ({ kind: "stale source", subject: url })),
    ...missingComponents(catalog, polls, now),
  ];
}

/** Components of the catalog that no fresh feed of their page lists, for pages that list all of theirs. */
function missingComponents(
  { pages, providers, platforms }: Catalog,
  polls: Polls,
  now: Date,
): Alarm[] {
  const tracked = [
    ...providers.flatMap(({ products }) => products),
    ...platforms.flatMap(({ parts }) => parts),
  ];
  const missing = tracked.flatMap(({ page: own, components }) =>
    components.flatMap(({ id, name, page = own }) => {
      const readings = (pages[page]?.feeds ?? []).flatMap(({ url }) => {
        const poll = polls.get(url);
        return poll && isFresh(poll.readAt, now) ? [poll.reading] : [];
      });
      const listed = readings.some(({ states }) => states.has(id));
      return !listed && readings[0]?.unnamed === "Not listed" ? [`${name} (${id}) on ${page}`] : [];
    }),
  );
  return [...new Set(missing)].map((subject) => ({ kind: "missing component", subject }));
}

async function staleHistories(db: D1Database, catalog: Catalog, now: Date): Promise<Alarm[]> {
  const reads = await lastReads(db);
  return historiesOf(catalog).flatMap(({ page, url }) => {
    const times = reads.get(page);
    const since = times?.readAt ?? times?.watchedFrom;
    return since !== undefined && now.getTime() - Date.parse(since) > HISTORY_FRESH_MS
      ? [{ kind: "stale source", subject: url }]
      : [];
  });
}

/** Raises what is new, clears what is over, and says whether every job that the board needs runs on time. */
export async function watch(db: D1Database, catalog: Catalog, now: Date): Promise<boolean> {
  const overdue = await overdueJobs(db, now);
  const lastPoll = await lastFinishedPoll(db);
  const polling = lastPoll !== null && isFresh(lastPoll, now);
  const found = [
    ...overdue.map((subject): Alarm => ({ kind: "overdue job", subject })),
    ...(await slowJobs(db)).map((subject): Alarm => ({ kind: "slow job", subject })),
    ...(polling
      ? [
          ...sourceAlarms(
            catalog,
            lastPoll,
            await askedFeeds(db, now),
            await lastReadings(db),
            now,
          ),
          ...(await staleHistories(db, catalog, now)),
        ]
      : []),
  ];
  const at = now.toISOString();
  const { results: open } = await db
    .prepare("SELECT kind, subject FROM alarms WHERE cleared_at IS NULL")
    .all<Alarm>();
  // Without a recent poll, nothing new is known about the sources, and their alarms stay as they are.
  const over = open.filter(
    (alarm) =>
      (polling || alarm.kind === "overdue job" || alarm.kind === "slow job") &&
      !found.some((other) => same(other, alarm)),
  );
  const raise = db.prepare(
    "INSERT INTO alarms (kind, subject, raised_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
  );
  const clear = db.prepare(
    "UPDATE alarms SET cleared_at = ? WHERE kind = ? AND subject = ? AND cleared_at IS NULL",
  );
  const changes = [
    ...found.map(({ kind, subject }) => raise.bind(kind, subject, at)),
    ...over.map(({ kind, subject }) => clear.bind(at, kind, subject)),
  ];
  if (changes.length > 0) await db.batch(changes);
  return overdue.every((job) => LOG_JOBS.includes(job));
}

const same = (a: Alarm, b: Alarm) => a.kind === b.kind && a.subject === b.subject;

async function lastFinishedPoll(db: D1Database): Promise<Date | null> {
  const last = await db
    .prepare("SELECT max(scheduled_at) AS last FROM polls WHERE finished_at IS NOT NULL")
    .first<string | null>("last");
  return last === null ? null : new Date(last);
}

async function askedFeeds(db: D1Database, now: Date): Promise<Map<string, Asked>> {
  const { results } = await db
    .prepare(
      `SELECT url, min(scheduled_at) AS first, max(scheduled_at) AS last
       FROM gathers WHERE scheduled_at >= ? GROUP BY url`,
    )
    .bind(new Date(now.getTime() - ASKED_WITHIN_MS).toISOString())
    .all<{ url: string; first: string; last: string }>();
  return new Map(
    results.map(({ url, first, last }) => [url, { first: new Date(first), last: new Date(last) }]),
  );
}
