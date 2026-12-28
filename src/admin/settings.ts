import { currentSettings } from "../collector/settings.ts";
import { DEFAULTS, type Setting, type Settings } from "../domain/settings.ts";
import type { SettingChange } from "../pages/console.ts";
import { SETTINGS_KEY } from "../site/content.ts";
import type { Hand } from "./audit.ts";
import type { Env } from "./env.ts";

/** Changes a setting, and notes in the audit who did it. The value that is on already changes nothing. */
export async function changeSetting<Name extends Setting>(
  db: D1Database,
  name: Name,
  value: Settings[Name],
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

/** The look in the public Worker's store, or null when the store has none or is away. */
export async function readPublicLook({ PAGES }: Env): Promise<string | null> {
  const settings = await PAGES.get<{ look: string }>(SETTINGS_KEY, "json").catch(() => null);
  return settings?.look ?? null;
}
