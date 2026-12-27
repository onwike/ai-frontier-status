import { DAILY_BUDGET, type SendClass } from "../domain/sends.ts";

/** The mail service allows 3,000 a month. Past this many, only alarms still go out. */
export const MONTHLY_GUARD = 2_900;

/** Takes one slot of the day's budget in a single statement, or returns false when none is left. */
export async function takeSlot(db: D1Database, kind: SendClass, now: Date): Promise<boolean> {
  return (await slot(db, kind, now).run()).meta.changes === 1;
}

/** The statement that takes the slot. It changes one row, or none when no slot is left. */
export function slot(db: D1Database, kind: SendClass, now: Date): D1PreparedStatement {
  const day = now.toISOString().slice(0, 10);
  const budget = kind === "test alarm" ? "contact" : kind;
  return db
    .prepare(
      `INSERT INTO sends (day, class, count)
       SELECT ?1, ?2, 1
       WHERE (?2 = 'alarm'
           OR (SELECT coalesce(sum(count), 0) FROM sends WHERE day LIKE ?3) < ?4)
         AND (SELECT coalesce(sum(count), 0) FROM sends
              WHERE day = ?1 AND replace(class, 'test alarm', 'contact') = ?5) < ?6
       ON CONFLICT (day, class) DO UPDATE SET count = count + 1`,
    )
    .bind(day, kind, `${day.slice(0, 7)}-%`, MONTHLY_GUARD, budget, DAILY_BUDGET[budget]);
}
