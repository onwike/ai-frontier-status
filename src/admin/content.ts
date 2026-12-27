import type { ConsoleData } from "../pages/console.ts";
import { currentSettings, lastChange } from "./settings.ts";

/** What the console shows. */
export async function readConsole(db: D1Database): Promise<ConsoleData> {
  const [settings, lookChange] = await Promise.all([currentSettings(db), lastChange(db, "look")]);
  return { settings, lookChange };
}
