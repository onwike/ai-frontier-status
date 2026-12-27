import { DEFAULTS, type Settings } from "../domain/settings.ts";

/** The settings by name. A setting that has no value yet is missing. */
export async function settingsIn(db: D1Database): Promise<Readonly<Record<string, unknown>>> {
  const { results } = await db
    .prepare("SELECT name, value FROM settings")
    .all<{ name: string; value: string }>();
  return Object.fromEntries(results.map(({ name, value }) => [name, JSON.parse(value) as unknown]));
}

/** Every setting, with the value that counts. */
export const currentSettings = async (db: D1Database): Promise<Settings> => ({
  ...DEFAULTS,
  ...(await settingsIn(db)),
});
