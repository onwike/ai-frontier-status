import {
  isCurrent,
  limitFrom,
  mayRun,
  monthOf,
  type Activity,
  type Budget,
} from "../domain/spending.ts";
import { currentSettings, settingsIn } from "./settings.ts";

/** A call that costs money. */
export interface PaidCall extends Omit<Activity, "on"> {
  /** The name of its switch. */
  setting: "summaries" | "real-requests";
}

/** The money set aside for one call. */
export interface Held {
  source: string;
  day: string;
  nanos: number;
}

/**
 * Sets the highest cost of a call aside, or returns null when the call may not go out. The statement
 * checks the limit once more, so calls that start at the same time can't pass it together.
 */
export async function setAside(
  db: D1Database,
  source: string,
  { setting, ...call }: PaidCall,
  at: Date,
): Promise<Held | null> {
  const settings: Readonly<Record<string, unknown>> = await currentSettings(db);
  const budget = await budgetAt(db, at);
  if (!mayRun({ ...call, on: settings[setting] === true }, budget)) return null;
  const held = { source, day: at.toISOString().slice(0, 10), nanos: call.highestCost };
  const { meta } = await db
    .prepare(
      `INSERT INTO costs (day, source, nanos, tokens)
       SELECT ?1, ?2, ?3, 0
       WHERE ?4 IS NULL
         OR (SELECT coalesce(sum(nanos), 0) FROM spending WHERE day >= ?5) + ?3 <= ?4
       ON CONFLICT (day, source) DO UPDATE SET nanos = nanos + excluded.nanos`,
    )
    .bind(held.day, source, held.nanos, budget.limit, monthOf(at))
    .run();
  return meta.changes === 1 ? held : null;
}

/** The statement that puts what a call cost in the place of the money set aside for it. */
export const settle = (
  db: D1Database,
  held: Held,
  cost: { nanos: number; tokens: number },
): D1PreparedStatement =>
  db
    .prepare(
      "UPDATE costs SET nanos = nanos - ? + ?, tokens = tokens + ? WHERE day = ? AND source = ?",
    )
    .bind(held.nanos, cost.nanos, cost.tokens, held.day, held.source);

/** The monthly limit, and what its month has cost by the given time. */
export async function budgetAt(db: D1Database, at: Date): Promise<Budget> {
  const limit = limitFrom((await settingsIn(db))["monthly-limit"]);
  const { results: bills } = await db
    .prepare("SELECT as_of AS asOf FROM bills")
    .all<{ asOf: string | null }>();
  if (!bills.every(({ asOf }) => isCurrent(asOf, at))) return { limit, spent: null };
  const spent = await db
    .prepare("SELECT sum(nanos) AS spent FROM spending WHERE day >= ?")
    .bind(monthOf(at))
    .first<number>("spent");
  return { limit, spent: spent ?? 0 };
}
