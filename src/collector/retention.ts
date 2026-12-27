/** How long the record of each single poll stays. The daily figures and the incidents stay for good. */
export const KEEP_DAYS = 30;

/** How long a cleared alarm, a digest and the daily counts of emails and neurons stay. */
export const KEEP_RECORD_DAYS = 90;

export async function expireRows(db: D1Database, now: Date): Promise<void> {
  const before = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const poll = before(KEEP_DAYS);
  const record = before(KEEP_RECORD_DAYS);
  await db.batch([
    // The day's figures have to be there before its states go.
    db
      .prepare(
        `DELETE FROM states
         WHERE scheduled_at < ? AND substr(scheduled_at, 1, 10) IN (SELECT day FROM days)`,
      )
      .bind(poll),
    ...["probes", "gathers", "polls"].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE scheduled_at < ?`).bind(poll),
    ),
    db.prepare("DELETE FROM alarms WHERE cleared_at < ?").bind(record),
    db
      .prepare(
        `DELETE FROM digests WHERE closed_at < ?
         AND day NOT IN (SELECT digest FROM alarms WHERE digest IS NOT NULL)`,
      )
      .bind(record),
    ...["sends", "neurons"].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE day < ?`).bind(record.slice(0, 10)),
    ),
  ]);
}
