import { settingsIn } from "../collector/settings.ts";
import { DEFAULTS, type Setting } from "../domain/settings.ts";
import type { SettingChange } from "../pages/console.ts";
import { SETTINGS_KEY } from "../site/content.ts";
import type { Env } from "./env.ts";

/** Who changes something, and when. */
export interface Hand {
  who: string;
  now: Date;
}

/** Every setting, with the value that counts. */
export const currentSettings = async (db: D1Database) => ({
  ...DEFAULTS,
  ...(await settingsIn(db)),
});

/** Changes a setting, and notes in the audit who did it. The value that is on already changes nothing. */
export async function changeSetting(
  db: D1Database,
  name: Setting,
  value: string,
  { who, now }: Hand,
): Promise<void> {
  const at = now.toISOString();
  const next = JSON.stringify(value);
  await db.batch([
    db
      .prepare(
        `INSERT INTO audit (at, who, name, old, new)
         SELECT ?1, ?2, ?3, old, ?4
         FROM (SELECT coalesce((SELECT value FROM settings WHERE name = ?3), ?5) AS old)
         WHERE old <> ?4`,
      )
      .bind(at, who, name, next, JSON.stringify(DEFAULTS[name])),
    db
      .prepare(
        `INSERT INTO settings (name, value, changed_at) VALUES (?, ?, ?)
         ON CONFLICT (name) DO UPDATE SET value = excluded.value, changed_at = excluded.changed_at
         WHERE value <> excluded.value`,
      )
      .bind(name, next, at),
  ]);
}

/** The last change of a setting, if there was one. */
export const lastChange = (db: D1Database, name: Setting): Promise<SettingChange | null> =>
  db
    .prepare(
      `SELECT at, old ->> '$' AS old, new ->> '$' AS new
       FROM audit WHERE name = ? ORDER BY id DESC LIMIT 1`,
    )
    .bind(name)
    .first<SettingChange>();

/** Copies the settings of the public Worker into its store, which takes one write a second. */
export async function publishSettings({ DB, PAGES }: Env): Promise<void> {
  const publish = async () => {
    const { look } = await currentSettings(DB);
    await PAGES.put(SETTINGS_KEY, JSON.stringify({ look }));
  };
  try {
    await publish();
  } catch {
    await scheduler.wait(1_000);
    await publish();
  }
}
