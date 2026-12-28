import { historiesOf } from "../collector/notices.ts";
import { DEFAULTS } from "../domain/settings.ts";
import { nameOfLook, type ConsoleData, type Problem } from "../pages/console.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { FALLBACKS_KEY } from "../site/content.ts";
import type { Env } from "./env.ts";

/** Each source whose last gathering failed, with its last good reading, given the catalog's histories. */
const SOURCES = `
  SELECT url AS subject, outcome || ': ' || detail AS detail, read_at AS at
  FROM gathers LEFT JOIN readings USING (url)
  WHERE outcome <> 'read' AND scheduled_at = (SELECT max(scheduled_at) FROM gathers)
  UNION ALL
  SELECT value ->> 'url', problem, read_at
  FROM histories JOIN json_each(?) ON page = value ->> 'page' WHERE problem IS NOT NULL
  UNION ALL
  SELECT source || ' bill', problem, as_of FROM bills WHERE problem IS NOT NULL
  ORDER BY subject`;

const ALARMS = `
  SELECT subject, kind AS detail, raised_at AS at
  FROM alarms WHERE cleared_at IS NULL ORDER BY at DESC, subject`;

const SUMMARIES = `
  SELECT subject, objection AS detail, written_at AS at
  FROM summaries WHERE objection IS NOT NULL ORDER BY at DESC, subject`;

/** What went wrong lately. */
export async function readDiagnostics({ DB, PAGES }: Env): Promise<ConsoleData["diagnostics"]> {
  const read = async (statement: D1PreparedStatement) => (await statement.all<Problem>()).results;
  const [sources, alarms, summaries, fallbacks] = await Promise.all([
    read(DB.prepare(SOURCES).bind(JSON.stringify(historiesOf(SEED_CATALOG)))),
    read(DB.prepare(ALARMS)),
    read(DB.prepare(SUMMARIES)),
    readFallbacks(PAGES),
  ]);
  return { sources, alarms, summaries, fallbacks };
}

/** The times at which the public site showed its default look. */
async function readFallbacks(pages: KVNamespace): Promise<Problem[]> {
  const subject = nameOfLook(DEFAULTS.look);
  const fallback = (at: string | null): Problem => ({ subject, detail: "", at });
  try {
    return ((await pages.get<string[]>(FALLBACKS_KEY, "json")) ?? []).map(fallback);
  } catch (error) {
    console.error("The fallbacks can't be read.", error);
    return [fallback(null)];
  }
}
