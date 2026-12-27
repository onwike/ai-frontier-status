import {
  ceilingFor,
  isCurrent,
  limitFrom,
  mayRun,
  monthOf,
  type Activity,
} from "../domain/spending.ts";
import { settingsIn } from "./settings.ts";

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
  activity: Activity,
  at: Date,
): Promise<Held | null> {
  const month = monthOf(at);
  const limit = limitFrom((await settingsIn(db))["monthly-limit"]);
  if (!mayRun(activity, { limit, spent: await spentSince(db, month, at) })) return null;
  const held = { source, day: at.toISOString().slice(0, 10), nanos: activity.highestCost };
  const { meta } = await db
    .prepare(
      `INSERT INTO costs (day, source, nanos, tokens)
       SELECT ?1, ?2, ?3, 0
       WHERE ?4 IS NULL OR (SELECT coalesce(sum(nanos), 0) FROM spending WHERE day >= ?5) <= ?4
       ON CONFLICT (day, source) DO UPDATE SET nanos = nanos + excluded.nanos`,
    )
    .bind(
      held.day,
      source,
      held.nanos,
      limit === null ? null : ceilingFor(limit, held.nanos),
      month,
    )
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

/** What the month has cost so far, or null while a bill isn't current. */
async function spentSince(db: D1Database, month: string, now: Date): Promise<number | null> {
  const { results: bills } = await db
    .prepare("SELECT as_of AS asOf FROM bills")
    .all<{ asOf: string | null }>();
  if (!bills.every(({ asOf }) => isCurrent(asOf, now))) return null;
  const spent = await db
    .prepare("SELECT sum(nanos) AS spent FROM spending WHERE day >= ?")
    .bind(month)
    .first<number>("spent");
  return spent ?? 0;
}
