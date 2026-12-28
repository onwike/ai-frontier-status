/** The scheduled jobs, with the minutes that each one may go without finishing a run. */
export const JOBS = {
  poll: 15,
  probes: 15,
  summaries: 15,
  spending: 3 * 60,
  "real-requests": 3 * 60,
  "processor-time": 3 * 60,
  "clean-up": 25 * 60,
  "log-scan": 25 * 60,
} as const;

export type Job = keyof typeof JOBS;

/** The jobs that read the logs. The board works without them, so an overdue one holds no ping back. */
export const LOG_JOBS: readonly Job[] = ["log-scan", "processor-time"];

/** Notes when a job finished, the outside check took a ping, or every summary had its answer. */
export async function finishJob(
  db: D1Database,
  job: Job | "ping" | "answers",
  now: Date,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO jobs (name, watched_from, finished_at) VALUES (?1, ?2, ?2)
       ON CONFLICT (name) DO UPDATE SET finished_at = excluded.finished_at`,
    )
    .bind(job, now.toISOString())
    .run();
}

/** The jobs that are overdue. The time of a job that hasn't run yet starts with the first call. */
export async function overdueJobs(db: D1Database, now: Date): Promise<Job[]> {
  const names = Object.keys(JOBS) as Job[];
  const watch = db.prepare(
    "INSERT INTO jobs (name, watched_from) VALUES (?, ?) ON CONFLICT DO NOTHING",
  );
  await db.batch(names.map((name) => watch.bind(name, now.toISOString())));
  const { results } = await db
    .prepare("SELECT name, coalesce(finished_at, watched_from) AS since FROM jobs")
    .all<{ name: string; since: string }>();
  const since = new Map(results.map((job) => [job.name, new Date(job.since)]));
  return names.filter((name) => {
    const quiet = now.getTime() - (since.get(name) ?? now).getTime();
    return quiet > JOBS[name] * 60_000;
  });
}
