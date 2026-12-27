/** How long the record of each single poll stays. The daily figures and the incidents stay for good. */
export const KEEP_DAYS = 30;

export async function expireRows(db: D1Database, now: Date): Promise<void> {
  const oldest = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString();
  await db.batch([
    db.prepare("DELETE FROM probes WHERE scheduled_at < ?").bind(oldest),
    ...["states", "gathers", "polls"].map((table) =>
      // The day's figures have to be there before its states go.
      db
        .prepare(
          `DELETE FROM ${table} WHERE scheduled_at < ?
           AND (NOT EXISTS (SELECT 1 FROM states AS s WHERE s.scheduled_at = ${table}.scheduled_at)
             OR substr(scheduled_at, 1, 10) IN (SELECT day FROM days))`,
        )
        .bind(oldest),
    ),
  ]);
}
