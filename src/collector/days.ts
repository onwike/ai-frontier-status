import { measure } from "../domain/availability.ts";
import type { State } from "../domain/state.ts";

const DAY_MS = 86_400_000;

/** Adds the figures of every finished day that has none yet. */
export async function saveDays(db: D1Database, now: Date): Promise<void> {
  const today = now.toISOString().slice(0, 10);
  const { results } = await db
    .prepare(
      `SELECT DISTINCT substr(scheduled_at, 1, 10) AS day FROM states
       WHERE scheduled_at < ? AND substr(scheduled_at, 1, 10) NOT IN (SELECT day FROM days)
       ORDER BY day`,
    )
    .bind(today)
    .all<{ day: string }>();
  for (const { day } of results) await saveDay(db, day);
}

async function saveDay(db: D1Database, day: string): Promise<void> {
  const from = new Date(`${day}T00:00:00.000Z`);
  const to = new Date(from.getTime() + DAY_MS);
  // The last reading of the day before still counts for its first minutes.
  const { results } = await db
    .prepare(
      `SELECT reference, state, scheduled_at FROM states
       WHERE scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at`,
    )
    .bind(new Date(from.getTime() - DAY_MS / 24).toISOString(), to.toISOString())
    .all<{ reference: string; state: State; scheduled_at: string }>();
  const insert = db.prepare(
    `INSERT INTO days (day, reference, normal_ms, known_ms) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  );
  const histories = Map.groupBy(results, ({ reference }) => reference);
  await db.batch(
    [...histories].map(([reference, rows]) => {
      const history = rows.map(({ state, scheduled_at }) => ({
        state,
        readAt: new Date(scheduled_at),
      }));
      const { normal, known } = measure(history, from, to);
      return insert.bind(day, reference, normal, known);
    }),
  );
}
