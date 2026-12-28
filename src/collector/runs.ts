import type { Catalog } from "../domain/catalog.ts";
import { STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import { SLOT_MS } from "../pages/data.ts";
import type { Run, Runs } from "../pages/engineering-data.ts";
import { feedsOf } from "./gather.ts";
import { JOBS } from "./jobs.ts";
import { lastPoll } from "./publish.ts";
import { KEEP_DAYS } from "./retention.ts";
import { currentSettings } from "./settings.ts";

/** The digest closes once a day, and a day can have 25 hours. */
const DIGEST_LIMIT_MINUTES = 26 * 60;

/** The last run that succeeded of each part, except for a part that's switched off. */
export async function lastRuns(db: D1Database, catalog: Catalog, now: Date): Promise<Runs> {
  const { probes, answers, "log-scan": logs, poll, ping, digest } = await finishedRuns(db);
  const settings = await currentSettings(db);
  const polled = await lastPoll(db);
  const run = (succeededAt: string | null, limitMinutes: number): Run => ({
    succeededAt,
    limitMinutes,
  });
  return {
    computedAt: now.toISOString(),
    everyMinutes: SLOT_MS / 60_000,
    staleAfterMinutes: STALE_AFTER_MINUTES,
    snapshotDays: KEEP_DAYS,
    providers: catalog.providers.length,
    platforms: catalog.platforms.length,
    parts: {
      sources: run(await lastFullReading(db, catalog), STALE_AFTER_MINUTES),
      probes: run(probes, JOBS.probes),
      poller: run(polled, JOBS.poll),
      ...(settings.summaries && { summarizer: run(answers, JOBS.summaries) }),
      logs: run(logs, JOBS["log-scan"]),
      database: run(polled, JOBS.poll),
      snapshots: run(poll, JOBS.poll),
      cache: run(now.toISOString(), JOBS.poll),
      ...(settings["alarm-emails"] && { email: run(digest, DIGEST_LIMIT_MINUTES) }),
      switch: run(ping, JOBS.poll),
    },
  };
}

type Finished = Record<
  "probes" | "answers" | "log-scan" | "poll" | "ping" | "digest",
  string | null
>;

/** A digest is done once its email has gone out, or at once when it holds no alarm to send. */
async function finishedRuns(db: D1Database): Promise<Finished> {
  const { results } = await db
    .prepare(
      `SELECT name, finished_at AS at FROM jobs
       UNION ALL
       SELECT 'digest', max(closed_at) FROM digests
       WHERE sent_at IS NOT NULL
       OR (slot_taken = 0 AND day NOT IN (SELECT digest FROM alarms WHERE digest IS NOT NULL))`,
    )
    .all<{ name: string; at: string | null }>();
  const none: Finished = {
    probes: null,
    answers: null,
    "log-scan": null,
    poll: null,
    ping: null,
    digest: null,
  };
  return { ...none, ...Object.fromEntries(results.map(({ name, at }) => [name, at])) };
}

/** The last time by which every feed had been read, or null while one has never been. */
async function lastFullReading(db: D1Database, catalog: Catalog): Promise<string | null> {
  const feeds = feedsOf(catalog).map(({ url }) => url);
  const read = await db
    .prepare(
      `SELECT count(*) AS feeds, min(read_at) AS oldest FROM readings
       WHERE url IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(feeds))
    .first<{ feeds: number; oldest: string | null }>();
  return read?.feeds === feeds.length ? read.oldest : null;
}
