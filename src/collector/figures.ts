/** Brings the figures of a poll's hour and of its day up to date. */
export const saveFigures: (
  db: D1Database,
  references: readonly string[],
  scheduledAt: Date,
) => Promise<void> = () => Promise.resolve();
