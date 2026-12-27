import { measure } from "../domain/availability.ts";
import type { State } from "../domain/state.ts";

const HOUR_MS = 3_600_000;

/** Brings the figures of a poll's hour and of its day up to date. */
export async function saveFigures(
  db: D1Database,
  references: readonly string[],
  scheduledAt: Date,
): Promise<void> {
  const from = new Date(Math.floor(scheduledAt.getTime() / HOUR_MS) * HOUR_MS);
  const to = new Date(from.getTime() + HOUR_MS);
  const day = from.toISOString().slice(0, 10);
  const named = JSON.stringify(references);
  // The last reading of the hour before still counts for the first minutes of this one.
  const { results } = await db
    .prepare(
      `SELECT reference, state, scheduled_at FROM states
       WHERE reference IN (SELECT value FROM json_each(?)) AND scheduled_at >= ? AND scheduled_at < ?`,
    )
    .bind(named, new Date(from.getTime() - HOUR_MS).toISOString(), to.toISOString())
    .all<{ reference: string; state: State; scheduled_at: string }>();
  const save = db.prepare(
    `INSERT INTO hours (reference, hour, normal_ms, down_ms, known_ms) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (reference, hour) DO UPDATE SET normal_ms = excluded.normal_ms,
       down_ms = excluded.down_ms, known_ms = excluded.known_ms`,
  );
  const histories = Map.groupBy(results, ({ reference }) => reference);
  await db.batch([
    ...[...histories].map(([reference, rows]) => {
      const history = rows.map((row) => ({ state: row.state, readAt: new Date(row.scheduled_at) }));
      const { normal, down, known } = measure(history, from, to);
      return save.bind(reference, from.toISOString(), normal, down, known);
    }),
    db
      .prepare(
        `INSERT INTO days (reference, day, normal_ms, down_ms, known_ms)
         SELECT reference, ?1, sum(normal_ms), sum(down_ms), sum(known_ms) FROM hours
         WHERE reference IN (SELECT value FROM json_each(?2)) AND hour >= ?1 AND hour < ?1 || 'T24'
         GROUP BY reference
         ON CONFLICT (reference, day) DO UPDATE SET normal_ms = excluded.normal_ms,
           down_ms = excluded.down_ms, known_ms = excluded.known_ms`,
      )
      .bind(day, named),
  ]);
}
