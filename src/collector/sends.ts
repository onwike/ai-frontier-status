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

export type SendClass = keyof typeof DAILY_BUDGET | "test alarm";

/** Takes one slot of the day's budget in a single statement, or returns false when none is left. */
export async function takeSlot(db: D1Database, kind: SendClass, now: Date): Promise<boolean> {
  return (await slot(db, kind, now).run()).meta.changes === 1;
}

/** The statement that takes the slot. It changes one row, or none when no slot is left. */
export function slot(db: D1Database, kind: SendClass, now: Date): D1PreparedStatement {
  const day = now.toISOString().slice(0, 10);
  return db
    .prepare(
      `INSERT INTO sends (day, class, count)
       SELECT ?1, ?2, 1
       WHERE ?2 = 'alarm'
         OR (SELECT coalesce(sum(count), 0) FROM sends WHERE day LIKE ?3) < ?4
       ON CONFLICT (day, class) DO UPDATE SET count = count + 1 WHERE count < ?5`,
    )
    .bind(
      day,
      kind,
      `${day.slice(0, 7)}-%`,
      MONTHLY_GUARD,
      DAILY_BUDGET[kind === "test alarm" ? "contact" : kind],
    );
}
