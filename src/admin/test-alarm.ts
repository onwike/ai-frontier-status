import type { TestAlarm } from "../pages/console.ts";
import { COPY } from "../pages/copy.ts";
import { note, type Hand } from "./audit.ts";
import type { Env } from "./env.ts";

const { outcomes: OUTCOMES } = COPY.console.email;

/** Has the collector send a test alarm, and notes in the audit what came of it. */
export async function sendTestAlarm({ DB, COLLECTOR }: Env, hand: Hand): Promise<void> {
  const outcome = await COLLECTOR.sendTestAlarm().then(() => OUTCOMES.sent, outcomeOf);
  await note(DB, hand, "test-alarm", null, outcome).run();
}

/** What the console says about an error of the collector. The log gets one without words of its own. */
function outcomeOf(error: unknown): string {
  const reason = String(error);
  const [, status] = /HTTP (\d{3})/.exec(reason) ?? [];
  if (status !== undefined) return OUTCOMES.refused(status);
  if (reason.includes(OUTCOMES.spent)) return OUTCOMES.spent;
  console.error("The test alarm failed.", error);
  return OUTCOMES.failed;
}

/** What came of the last test alarm, if there was one. */
export const lastTestAlarm = (db: D1Database): Promise<TestAlarm | null> =>
  db
    .prepare(
      `SELECT at, new ->> '$' AS outcome
       FROM audit WHERE name = 'test-alarm' ORDER BY id DESC LIMIT 1`,
    )
    .first<TestAlarm>();
