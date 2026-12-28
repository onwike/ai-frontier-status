/** How many emails of each class may go out in a day. Together they come to the mail service's 100. */
export const DAILY_BUDGET = {
  alarm: 1,
  catalog: 3,
  "log scan": 1,
  "held contact": 1,
  "test alarm": 1,
  contact: 94,
} as const;

/** A test alarm comes out of the budget of contact. */
export type SendClass = keyof typeof DAILY_BUDGET;
