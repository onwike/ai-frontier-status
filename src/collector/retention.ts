/** How long single readings, probes and hourly figures stay. The daily figures and the incidents stay for good. */
export const KEEP_DAYS = 30;

/** How long the times of a poll, a cleared alarm, a digest, a disagreement or a notice that is over and the daily counts of emails and neurons stay. */
export const KEEP_RECORD_DAYS = 90;

export async function expireRows(db: D1Database, now: Date): Promise<void> {
  const before = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const poll = before(KEEP_DAYS);
  const record = before(KEEP_RECORD_DAYS);
  await db.batch([
    db.prepare("DELETE FROM hours WHERE hour < ?").bind(poll),
    ...["states", "probes", "gathers"].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE scheduled_at < ?`).bind(poll),
    ),
    db.prepare("DELETE FROM polls WHERE scheduled_at < ?").bind(record),
    db.prepare("DELETE FROM alarms WHERE cleared_at < ?").bind(record),
    db.prepare("DELETE FROM notices WHERE ended_at < ?").bind(record),
    db.prepare("DELETE FROM disagreements WHERE ended_at < ?").bind(record),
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
