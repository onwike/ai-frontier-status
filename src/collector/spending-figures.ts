import { DOLLAR, isCurrent, limitReached, monthOf } from "../domain/spending.ts";
import { SPENDING_KEY, type SpendingData } from "../pages/spending-data.ts";
import { budgetAt } from "./spending.ts";

/** Writes what the board costs into an entry of its own. */
export async function publishSpending(
  db: D1Database,
  pages: KVNamespace,
  now: Date,
): Promise<void> {
  await pages.put(SPENDING_KEY, JSON.stringify(await spendingData(db, now)));
}

export async function spendingData(db: D1Database, now: Date): Promise<SpendingData> {
  const budget = await budgetAt(db, now);
  const { results: sources } = await db
    .prepare(
      `SELECT source, total(nanos) AS spent, total(iif(billed, 0, nanos)) AS estimated,
         count(bills.source) > 0 AS hasBill, max(as_of) AS asOf
       FROM (SELECT * FROM spending WHERE day >= ?) FULL JOIN bills USING (source)
       GROUP BY source ORDER BY source`,
    )
    .bind(monthOf(now))
    .all<{
      source: string;
      spent: number;
      estimated: number;
      hasBill: number;
      asOf: string | null;
    }>();
  const tokens = await db
    .prepare("SELECT sum(tokens) AS tokens FROM costs WHERE day = ?")
    .bind(now.toISOString().slice(0, 10))
    .first<number>("tokens");
  return {
    computedAt: now.toISOString(),
    month: monthOf(now),
    spent: budget.spent === null ? null : budget.spent / DOLLAR,
    estimated: sources.reduce((sum, { estimated }) => sum + estimated, 0) / DOLLAR,
    limitReached: limitReached(budget),
    sources: Object.fromEntries(
      sources.map(({ source, spent, estimated, hasBill, asOf }) => [
        source,
        {
          spent: hasBill && !isCurrent(asOf, now) ? null : spent / DOLLAR,
          estimated: estimated / DOLLAR,
          billedUntil: asOf,
        },
      ]),
    ),
    tokensToday: tokens ?? 0,
    realRequests: {},
  };
}
