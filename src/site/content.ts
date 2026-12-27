import { BOARD_KEY, noData, type PageData } from "../pages/data.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";

/** The entry with the site's settings, such as {"look": "chart"}. */
export const SETTINGS_KEY = "settings";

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

/** The name of the look that the settings choose, if the site has it. */
export async function readLook(
  pages: KVNamespace,
  looks: Readonly<Record<string, unknown>>,
  otherwise: string,
): Promise<string> {
  try {
    const settings = await pages.get<{ look?: string }>(SETTINGS_KEY, "json");
    const look = settings?.look;
    if (look !== undefined && Object.hasOwn(looks, look)) return look;
    console.warn(`The settings name no known look: ${String(look)}.`);
  } catch (error) {
    console.error("The settings can't be read.", error);
  }
  return otherwise;
}
