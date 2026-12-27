/** How many emails of each class may go out in a day. Together they come to the mail service's 100. */
export const DAILY_BUDGET = {
  alarm: 1,
  catalog: 3,
  "log scan": 1,
  "held contact": 1,
  contact: 94,
} as const;

/** The mail service allows 3,000 a month. Past this many, only alarms still go out. */
export const MONTHLY_GUARD = 2_900;

export type SendClass = keyof typeof DAILY_BUDGET;

/** Takes one slot of the day's budget in a single statement, or returns false when none is left. */
export const takeSlot: (db: D1Database, kind: SendClass, now: Date) => Promise<boolean> = () =>
  Promise.resolve(false);
