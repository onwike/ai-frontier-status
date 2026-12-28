export const measureJobs: (
  db: D1Database,
  logs: AnalyticsSQLBinding,
  collector: string,
  jobOf: (cron: string) => string | undefined,
  scheduledAt: Date,
) => Promise<void> = () => Promise.resolve();
