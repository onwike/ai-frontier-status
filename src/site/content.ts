import { BOARD_KEY, noData, type PageData } from "../pages/data.ts";
import { ENGINEERING_KEY, type EngineeringData, type Records } from "../pages/engineering-data.ts";
import { HOUR_MS } from "../pages/figures.ts";
import { SPENDING_KEY, type SpendingData } from "../pages/spending-data.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { readBuild } from "./assets.ts";

/** The entry with the site's settings, such as {"look": "chart"}. */
export const SETTINGS_KEY = "settings";

/** The entry with the times at which the settings named no look, the newest first. */
export const FALLBACKS_KEY = "look-fallbacks";

const KEPT_FALLBACKS = 10;

/** Without readable data every state is Unknown, and the page still answers. */
export async function readData(pages: KVNamespace, now: Date): Promise<PageData> {
  try {
    const data = await pages.get<PageData>(BOARD_KEY, "json");
    if (data !== null) return data;
    console.warn("There is no page data yet.");
  } catch (error) {
    console.error("The page data can't be read.", error);
  }
  return noData(SEED_CATALOG, now);
}

/** An entry of the collector, or null while there's nothing to read. */
async function readable<T>(read: () => Promise<T | null>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    console.error("The board's records can't be read.", error);
    return null;
  }
}

/** What the engineering page is drawn from, as far as it's there. */
export async function readRecords(pages: KVNamespace, files: Fetcher): Promise<Partial<Records>> {
  const [board, spending, build] = await Promise.all([
    readable(() => pages.get<EngineeringData>(ENGINEERING_KEY, "json")),
    readable(() => pages.get<SpendingData>(SPENDING_KEY, "json")),
    readBuild(files),
  ]);
  return { ...board, ...(spending && { spending }), ...(build && { build }) };
}

/** What stands at an address such as /engineering/runs.json, or undefined for any other. */
export async function readRecord(
  pages: KVNamespace,
  files: Fetcher,
  path: string,
): Promise<unknown> {
  const name = /^\/engineering\/([a-z]+)\.json$/.exec(path)?.[1];
  if (name === undefined) return undefined;
  return new Map(Object.entries(await readRecords(pages, files))).get(name);
}

/** The name of the look that the settings choose, or null when the site has none by that name. */
export async function readLook(
  pages: KVNamespace,
  looks: Readonly<Record<string, unknown>>,
): Promise<string | null> {
  try {
    const settings = await pages.get<{ look?: string }>(SETTINGS_KEY, "json");
    const look = settings?.look;
    if (look !== undefined && Object.hasOwn(looks, look)) return look;
    console.warn(`The settings name no known look: ${String(look)}.`);
  } catch (error) {
    console.error("The settings can't be read.", error);
  }
  return null;
}

/** Notes for the console that the site showed its default look, at most once an hour. */
export async function noteFallback(pages: KVNamespace, now: Date): Promise<void> {
  try {
    const times = (await pages.get<string[]>(FALLBACKS_KEY, "json")) ?? [];
    const [last] = times;
    if (last !== undefined && now.getTime() - Date.parse(last) < HOUR_MS) return;
    const kept = [now.toISOString(), ...times].slice(0, KEPT_FALLBACKS);
    await pages.put(FALLBACKS_KEY, JSON.stringify(kept));
  } catch (error) {
    console.error("The fallback can't be noted.", error);
  }
}
