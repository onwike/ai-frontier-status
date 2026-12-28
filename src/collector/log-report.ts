import type { Mail } from "./mail.ts";

export const writeLogReport: (db: D1Database, scheduledAt: Date) => Promise<void> = () =>
  Promise.resolve();

export const sendLogReports: (db: D1Database, mail: Mail) => Promise<void> = () =>
  Promise.resolve();
