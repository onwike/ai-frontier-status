import { readFindings } from "../domain/logs.ts";

/** The names of the board's own Workers in the environment that the collector runs in. */
export type Workers = Readonly<Record<"site" | "admin" | "collector" | "contact", string>>;

/**
 * The warnings and errors, with every exception among them. The names of the board's Workers begin
 * alike, and those of preview end alike.
 */
const ENTRIES = `
  SELECT scriptName AS worker, level, substring(message, 1, 1000) AS words, COUNT(*) AS count,
    approx_min(timestamp) AS firstAt, approx_max(timestamp) AS lastAt
  FROM logs.workersLogs
  WHERE timestamp >= $from AND timestamp < $to
    AND scriptName LIKE 'ai-frontier-status%'
    AND endsWith(scriptName, '-preview') = endsWith($collector, '-preview')
    AND logType = 'cf-worker' AND level IN ('warn', 'error')
  GROUP BY worker, level, words ORDER BY lastAt DESC LIMIT 1000`;

/** Saves what the Workers logged as a warning or an error over the last 24 hours. */
export async function scanLogs(
  db: D1Database,
  logs: AnalyticsSQLBinding,
  { collector }: Workers,
  scheduledAt: Date,
): Promise<void> {
  const { from, to } = lastDay(scheduledAt);
  const { data } = await logs.query({ query: ENTRIES, params: { from, to, collector } });
  await db
    .prepare(
      `INSERT INTO findings (worker, level, pattern, message, first_at, last_at, count)
       SELECT value ->> 'worker', value ->> 'level', value ->> 'pattern', value ->> 'message',
         value ->> 'firstAt', value ->> 'lastAt', value ->> 'count'
       FROM json_each(?1) WHERE true
       ON CONFLICT (worker, level, pattern) DO UPDATE
       SET message = excluded.message, last_at = excluded.last_at, count = count + excluded.count
       WHERE last_at < ?2`,
    )
    .bind(JSON.stringify(readFindings(data)), from)
    .run();
}

const HOUR_MS = 3_600_000;

/** The 24 hours before the full hour, whose entries have all arrived by the time of the run. */
export function lastDay(scheduledAt: Date): { from: string; to: string } {
  const to = Math.floor(scheduledAt.getTime() / HOUR_MS) * HOUR_MS;
  return { from: new Date(to - 24 * HOUR_MS).toISOString(), to: new Date(to).toISOString() };
}
