/** The scheduled jobs, with the minutes that each one may go without finishing a run. */
export const JOBS = {
  poll: 15,
  probes: 15,
  summaries: 15,
  "daily figures": 25 * 60,
} as const;

export type Job = keyof typeof JOBS;

/** Notes that a job has finished a run. */
export const finishJob: (db: D1Database, job: Job, now: Date) => Promise<void> = () =>
  Promise.resolve();

/** The jobs that are overdue. The time of a job that hasn't run yet starts with the first call. */
export const overdueJobs: (db: D1Database, now: Date) => Promise<Job[]> = () => Promise.resolve([]);
