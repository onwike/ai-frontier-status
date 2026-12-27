import type { SpendingData } from "../pages/spending-data.ts";

/** Writes what the board costs into an entry of its own. */
export const publishSpending: (
  db: D1Database,
  pages: KVNamespace,
  now: Date,
) => Promise<void> = () => Promise.resolve();

export const spendingData: (db: D1Database, now: Date) => Promise<SpendingData> = () =>
  Promise.resolve({
    computedAt: "",
    month: "",
    spent: null,
    estimated: 0,
    limitReached: null,
    sources: {},
    tokensToday: 0,
  });
