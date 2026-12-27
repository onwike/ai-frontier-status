import type { TestAlarm } from "../pages/console.ts";
import type { Env } from "./env.ts";
import type { Hand } from "./settings.ts";

/** Has the collector send a test alarm, and notes in the audit what came of it. */
export async function sendTestAlarm({ DB, COLLECTOR }: Env, { who, now }: Hand): Promise<void> {
  const outcome = await COLLECTOR.sendTestAlarm().then(
    () => "Sent.",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  await DB.prepare(
    "INSERT INTO audit (at, who, name, old, new) VALUES (?, ?, 'test-alarm', 'null', ?)",
  )
    .bind(now.toISOString(), who, JSON.stringify(outcome))
    .run();
}

/** What came of the last test alarm, if there was one. */
export const lastTestAlarm = (db: D1Database): Promise<TestAlarm | null> =>
  db
    .prepare(
      `SELECT at, new ->> '$' AS outcome
       FROM audit WHERE name = 'test-alarm' ORDER BY id DESC LIMIT 1`,
    )
    .first<TestAlarm>();
