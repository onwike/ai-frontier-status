import { DOLLAR, inDollars, monthOf } from "../domain/spending.ts";
import { SPENDING_KEY, type SpendingData } from "../pages/spending-data.ts";
import { budgetAt } from "./spending.ts";

/** Writes what the board's AI calls cost into an entry of its own. */
export async function publishSpending(
  db: D1Database,
  pages: KVNamespace,
  now: Date,
): Promise<void> {
  await pages.put(SPENDING_KEY, JSON.stringify(await spendingData(db, now)));
}

export async function spendingData(db: D1Database, now: Date): Promise<SpendingData> {
  const { spent } = await budgetAt(db, now);
  const unbilled = await db
    .prepare("SELECT sum(nanos) AS nanos FROM spending WHERE day >= ? AND NOT billed")
    .bind(monthOf(now))
    .first<number>("nanos");
  const tokens = await db
    .prepare("SELECT sum(tokens) AS tokens FROM costs WHERE day = ?")
    .bind(now.toISOString().slice(0, 10))
    .first<number>("tokens");
  return {
    computedAt: now.toISOString(),
    month: monthOf(now),
    spentDollars: spent === null ? null : inDollars(spent),
    feeDollars: null,
    estimatedDollars: (unbilled ?? 0) / DOLLAR,
    tokensToday: tokens ?? 0,
  };
}
