/** The names of the board's own Workers in the environment that the collector runs in. */
export type Workers = Readonly<Record<"site" | "admin" | "collector" | "contact", string>>;

export const scanLogs: (
  db: D1Database,
  logs: AnalyticsSQLBinding,
  workers: Workers,
  scheduledAt: Date,
) => Promise<void> = () => Promise.resolve();
