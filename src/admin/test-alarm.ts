import type { TestAlarm } from "../pages/console.ts";
import { note, type Hand } from "./audit.ts";
import type { Env } from "./env.ts";

/** Has the collector send a test alarm, and notes in the audit what came of it. */
export async function sendTestAlarm({ DB, COLLECTOR }: Env, hand: Hand): Promise<void> {
  const outcome = await COLLECTOR.sendTestAlarm().then(
    () => "Sent.",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  await note(DB, hand, "test-alarm", null, outcome).run();
}

/** What came of the last test alarm, if there was one. */
export const lastTestAlarm = (db: D1Database): Promise<TestAlarm | null> =>
  db
    .prepare(
      `SELECT at, new ->> '$' AS outcome
       FROM audit WHERE name = 'test-alarm' ORDER BY id DESC LIMIT 1`,
    )
    .first<TestAlarm>();
