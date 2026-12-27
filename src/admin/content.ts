import { currentSettings } from "../collector/settings.ts";
import type { ConsoleData } from "../pages/console.ts";
import { lastChange } from "./settings.ts";

/** What the console shows. */
export async function readConsole(db: D1Database): Promise<ConsoleData> {
  const [settings, lookChange] = await Promise.all([currentSettings(db), lastChange(db, "look")]);
  return { settings, lookChange, testAlarm: null, sent: {}, pingedAt: null };
}
