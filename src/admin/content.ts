import { currentSettings } from "../collector/settings.ts";
import type { ConsoleData } from "../pages/console.ts";
import { lastChange } from "./settings.ts";
import { lastTestAlarm } from "./test-alarm.ts";

/** What the console shows. */
export async function readConsole(db: D1Database, now: Date): Promise<ConsoleData> {
  const [settings, lookChange, testAlarm, sent, pingedAt] = await Promise.all([
    currentSettings(db),
    lastChange(db, "look"),
    lastTestAlarm(db),
    sentOn(db, now),
    db.prepare("SELECT finished_at FROM jobs WHERE name = 'ping'").first<string>("finished_at"),
  ]);
  return { settings, lookChange, testAlarm, sent, pingedAt, submissions: null };
}

/** How many emails of each class went out on a day of the mail service, which is one of UTC. */
async function sentOn(db: D1Database, now: Date): Promise<ConsoleData["sent"]> {
  const { results } = await db
    .prepare("SELECT class, count FROM sends WHERE day = ?")
    .bind(now.toISOString().slice(0, 10))
    .all<{ class: string; count: number }>();
  return Object.fromEntries(results.map((row) => [row.class, row.count]));
}
