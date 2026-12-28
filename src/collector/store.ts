import type { FeedReading } from "../domain/feeds/reading.ts";
import { freshTime } from "../domain/freshness.ts";
import type { Poll } from "../domain/official.ts";
import type { ReportedState, State } from "../domain/state.ts";
import type { Feed, Gather } from "./gather.ts";

/** Records that the poll began. A second run for the same scheduled time gets false and does nothing. */
export async function startPoll(db: D1Database, scheduledAt: Date, now: Date): Promise<boolean> {
  const { meta } = await db
    .prepare("INSERT INTO polls (scheduled_at, started_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .bind(scheduledAt.toISOString(), now.toISOString())
    .run();
  return meta.changes === 1;
}

/** Notes how long every feed's last reading was fresh since the poll before. */
export async function noteFreshness(
  db: D1Database,
  scheduledAt: Date,
  feeds: readonly Feed[],
): Promise<void> {
  const at = scheduledAt.toISOString();
  const before = await db
    .prepare("SELECT max(scheduled_at) AS before FROM polls WHERE scheduled_at < ?")
    .bind(at)
    .first<string | null>("before");
  if (before === null) return;
  const readings = await lastReadings(db);
  const times = feeds.map(({ url }) => readings.get(url)?.readAt);
  await db
    .prepare("UPDATE polls SET fresh_ms = ? WHERE scheduled_at = ?")
    .bind(freshTime(times, new Date(before), scheduledAt), at)
    .run();
}

/** Writes one entry for each feed and keeps each good reading unless a newer one is there. */
export async function saveGathers(
  db: D1Database,
  scheduledAt: Date,
  gathers: readonly Gather[],
): Promise<void> {
  const entry = db.prepare(
    `INSERT INTO gathers (scheduled_at, url, gathered_at, outcome, detail) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING`,
  );
  const latest = db.prepare(
    `INSERT INTO readings (url, read_at, states, unnamed) VALUES (?, ?, ?, ?)
     ON CONFLICT (url) DO UPDATE
     SET read_at = excluded.read_at, states = excluded.states, unnamed = excluded.unnamed
     WHERE excluded.read_at > readings.read_at`,
  );
  await db.batch(
    gathers.flatMap((gather) => {
      const at = gather.at.toISOString();
      const detail = gather.outcome === "read" ? null : gather.detail;
      const written = entry.bind(scheduledAt.toISOString(), gather.url, at, gather.outcome, detail);
      if (gather.outcome !== "read") return [written];
      const { states, unnamed } = gather.reading;
      return [written, latest.bind(gather.url, at, JSON.stringify([...states]), unnamed)];
    }),
  );
}

/** The last good reading of each feed, for the rules that set the states. */
export async function lastReadings(db: D1Database): Promise<Map<string, Poll>> {
  const { results } = await db
    .prepare("SELECT url, read_at, states, unnamed FROM readings")
    .all<{ url: string; read_at: string; states: string; unnamed: FeedReading["unnamed"] }>();
  return new Map(
    results.map(({ url, read_at, states, unnamed }) => {
      const entries = JSON.parse(states) as [string, ReportedState][];
      return [url, { readAt: new Date(read_at), reading: { states: new Map(entries), unnamed } }];
    }),
  );
}

/**
 * Opens, worsens and closes incidents and absences, and marks the poll as finished in the same
 * transaction. An incident ends when its state is Operational again or Not listed, or once the catalog
 * no longer has its reference. An absence ends when its state is Operational again. A poll that a later
 * one has overtaken changes none of them.
 */
export async function finishPoll(
  db: D1Database,
  scheduledAt: Date,
  states: ReadonlyMap<string, State>,
  now: Date,
): Promise<void> {
  const at = scheduledAt.toISOString();
  const open = db.prepare(
    `INSERT INTO incidents (reference, opened_at, worst) SELECT ?2, ?1, ?3
     WHERE NOT EXISTS (SELECT 1 FROM polls WHERE scheduled_at > ?1 AND finished_at IS NOT NULL)
     ON CONFLICT (reference) WHERE closed_at IS NULL
     DO UPDATE SET worst = excluded.worst WHERE excluded.worst = 'Down'`,
  );
  const close = db.prepare(
    `UPDATE incidents SET closed_at = ?1 WHERE reference = ?2 AND closed_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM polls WHERE scheduled_at > ?1 AND finished_at IS NOT NULL)`,
  );
  const retire = db.prepare(
    `UPDATE incidents SET closed_at = ?1 WHERE closed_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM polls WHERE scheduled_at > ?1 AND finished_at IS NOT NULL)
     AND reference NOT IN (SELECT value FROM json_each(?2))`,
  );
  const leave = db.prepare(
    `INSERT INTO absences (reference) SELECT value FROM json_each(?2)
     WHERE NOT EXISTS (SELECT 1 FROM polls WHERE scheduled_at > ?1 AND finished_at IS NOT NULL)
     ON CONFLICT (reference) DO UPDATE SET back_at = NULL WHERE back_at IS NOT NULL`,
  );
  const comeBack = db.prepare(
    `UPDATE absences SET back_at = ?1 WHERE back_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM polls WHERE scheduled_at > ?1 AND finished_at IS NOT NULL)
     AND reference IN (SELECT value FROM json_each(?2))`,
  );
  const those = (wanted: State): string =>
    JSON.stringify(
      [...states].flatMap(([reference, state]) => (state === wanted ? [reference] : [])),
    );
  const record = db.prepare("INSERT INTO states (scheduled_at, reference, state) VALUES (?, ?, ?)");
  await db.batch([
    ...[...states].map(([reference, state]) => record.bind(at, reference, state)),
    ...[...states].flatMap(([reference, state]) => {
      if (state === "Degraded" || state === "Down") return [open.bind(at, reference, state)];
      return state === "Unknown" ? [] : [close.bind(at, reference)];
    }),
    retire.bind(at, JSON.stringify([...states.keys()])),
    leave.bind(at, those("Not listed")),
    comeBack.bind(at, those("Operational")),
    db
      .prepare("UPDATE polls SET finished_at = ? WHERE scheduled_at = ? AND finished_at IS NULL")
      .bind(now.toISOString(), at),
  ]);
}
