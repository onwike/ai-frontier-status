export const DAILY_BUDGET = {
  alarm: 0,
  catalog: 0,
  "log scan": 0,
  "held contact": 0,
  contact: 0,
} as const;

export type SendClass = keyof typeof DAILY_BUDGET | "test alarm";
