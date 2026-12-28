import { readProcessorTimes } from "../domain/logs.ts";
import { PROCESSOR_BUDGET_MS } from "../domain/reliability.ts";
import type { Processor } from "../pages/engineering-data.ts";
import { JOBS } from "./jobs.ts";
import { lastDay } from "./log-scan.ts";

const RUNS = `
  SELECT invocationLabel AS cron, COUNT(*) AS runs,
    quantileWeighted(0.99, cpuTimeMs, sampleInterval) AS ms
  FROM logs.workersLogs
  WHERE timestamp >= $from AND timestamp < $to AND scriptName = $collector
    AND logType = 'cf-worker-event' AND invocationType = 'scheduled'
  GROUP BY cron`;

/** Saves the processor time of the collector's jobs over the last 24 hours in the place of the last one. */
export async function measureJobs(
  db: D1Database,
  logs: AnalyticsSQLBinding,
  collector: string,
  jobOf: (cron: string) => string | undefined,
  scheduledAt: Date,
): Promise<void> {
  const { data } = await logs.query({
    query: RUNS,
    params: { ...lastDay(scheduledAt), collector },
  });
  const times = readProcessorTimes(data)
    .map((time) => ({ ...time, job: jobOf(time.cron) }))
    .filter(({ job }) => job !== undefined);
  if (times.length === 0) throw new Error("The logs hold no run of a job.");
  await db.batch([
    db.prepare("DELETE FROM processor_time"),
    db
      .prepare(
        `INSERT INTO processor_time (job, runs, ms, measured_at)
         SELECT value ->> 'job', value ->> 'runs', value ->> 'ms', ?
         FROM json_each(?)`,
      )
      .bind(scheduledAt.toISOString(), JSON.stringify(times)),
  ]);
}

/** The jobs whose processor time is above the budget. */
export async function slowJobs(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT job FROM processor_time WHERE ms > ?")
    .bind(PROCESSOR_BUDGET_MS)
    .all<{ job: string }>();
  return results.map(({ job }) => job);
}

/** The last measurement, or undefined while there's none or once the next one is overdue. */
export async function lastProcessorTime(db: D1Database, now: Date): Promise<Processor | undefined> {
  const { results } = await db
    .prepare("SELECT job, runs, ms, measured_at AS at FROM processor_time ORDER BY ms DESC, job")
    .all<{ job: string; runs: number; ms: number; at: string }>();
  const [slowest] = results;
  if (slowest === undefined) return undefined;
  const at = new Date(slowest.at);
  if (now.getTime() - at.getTime() > JOBS["processor-time"] * 60_000) return undefined;
  return {
    window: { hours: 24, ...lastDay(at) },
    computedAt: slowest.at,
    percentile: 99,
    budgetMs: PROCESSOR_BUDGET_MS,
    jobs: results.map(({ job: name, runs, ms }) => ({ name, runs, ms })),
  };
}
