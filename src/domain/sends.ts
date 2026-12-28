/**
 * How many emails of each class may go out in a day. The number for test alarms counts only without
 * a budget for contact emails in the database.
 */
export const DAILY_BUDGET = { alarm: 1, catalog: 3, "log scan": 1, "test alarm": 3 } as const;

export type SendClass = keyof typeof DAILY_BUDGET;

/** The most emails that the mail service sends in a day. */
export const DAILY_LIMIT = 100;
