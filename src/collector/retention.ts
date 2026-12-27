/** How long the record of each single poll stays. The daily figures and the incidents stay for good. */
export const KEEP_DAYS = 30;

export async function expireRows(db: D1Database, now: Date): Promise<void> {
  const oldest = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString();
  await db.batch([
    // The day's figures have to be there before its states go.
    db
      .prepare(
        `DELETE FROM states
         WHERE scheduled_at < ? AND substr(scheduled_at, 1, 10) IN (SELECT day FROM days)`,
      )
      .bind(oldest),
    ...["probes", "gathers", "polls"].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE scheduled_at < ?`).bind(oldest),
    ),
  ]);
}
