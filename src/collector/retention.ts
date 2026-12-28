/** How long single readings, probes, real requests, hourly figures and findings in the logs stay. The daily figures, the incidents and what the status pages wrote about them stay for good. */
export const KEEP_DAYS = 30;

/** How long the board's records about itself stay. */
const KEEP_RECORD_DAYS = 90;

export async function expireRows(db: D1Database, now: Date): Promise<void> {
  const before = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const poll = before(KEEP_DAYS);
  const record = before(KEEP_RECORD_DAYS);
  const day = record.slice(0, 10);
  await db.batch([
    db.prepare("DELETE FROM hours WHERE hour < ?").bind(poll),
    db.prepare("DELETE FROM real_requests WHERE hour < ?").bind(poll),
    db.prepare("DELETE FROM states WHERE scheduled_at < ?").bind(poll),
    db.prepare("DELETE FROM probes WHERE scheduled_at < ?").bind(poll),
    db.prepare("DELETE FROM gathers WHERE scheduled_at < ?").bind(poll),
    db.prepare("DELETE FROM findings WHERE last_at < ?").bind(poll),
    db.prepare("DELETE FROM polls WHERE scheduled_at < ?").bind(record),
    db.prepare("DELETE FROM alarms WHERE cleared_at < ?").bind(record),
    db.prepare("DELETE FROM disagreements WHERE ended_at < ?").bind(record),
    db
      .prepare(
        `DELETE FROM digests WHERE closed_at < ?
         AND day NOT IN (SELECT digest FROM alarms WHERE digest IS NOT NULL)`,
      )
      .bind(record),
    db.prepare("DELETE FROM sends WHERE day < ?").bind(day),
    db.prepare("DELETE FROM neurons WHERE day < ?").bind(day),
    db.prepare("DELETE FROM costs WHERE day < ?").bind(day),
    db.prepare("DELETE FROM bill_days WHERE day < ?").bind(day),
  ]);
}
