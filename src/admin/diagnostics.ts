import { historiesOf } from "../collector/notices.ts";
import { inert } from "../domain/inert.ts";
import type { Finding } from "../domain/logs.ts";
import { DEFAULTS } from "../domain/settings.ts";
import { nameOfLook, type ConsoleData, type Entry } from "../pages/console.ts";
import { COPY } from "../pages/copy.ts";
import { DAY_MS } from "../pages/figures.ts";
import { capitalized } from "../pages/sentences.ts";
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

/** What failed at each source of the polls since the given time, once for each reason, the latest first. */
const FAILURES = `
  SELECT url AS subject, outcome || ': ' || detail AS detail, max(gathered_at) AS at, count(*) AS times
  FROM gathers WHERE outcome <> 'read' AND scheduled_at >= ?
  GROUP BY url, outcome, detail ORDER BY at DESC, subject, detail LIMIT 50`;

const ALARMS = `
  SELECT subject, kind AS detail, raised_at AS at
  FROM alarms WHERE cleared_at IS NULL ORDER BY at DESC, subject`;

const { names, failed, answer } = COPY.console.diagnostics;
const NAMES: ReadonlyMap<string, string> = new Map([
  ...Object.entries({ ...names, ...COPY.engineering.reliability.jobs }),
  ...SEED_CATALOG.providers.map(({ id, name }) => [id, name] as const),
]);

/** What the log scan has found since the given time, the newest first. */
const FINDINGS = `
  SELECT worker, level, message, count, last_at AS lastAt
  FROM findings WHERE last_at >= ? ORDER BY lastAt DESC, id LIMIT 50`;

/** The last finished request to each provider. One that still runs has no cost yet. */
const REAL_REQUESTS = `
  SELECT provider, model, sent_at AS at, answered_ms AS ms, tokens, problem
  FROM real_requests WHERE (provider, hour) IN
    (SELECT provider, max(hour) FROM real_requests WHERE nanos IS NOT NULL GROUP BY provider)
  ORDER BY provider`;

/** What went wrong lately, and what came of the last real requests. */
export async function readDiagnostics(
  { DB, PAGES }: Env,
  now: Date,
): Promise<ConsoleData["diagnostics"]> {
  const read = async (statement: D1PreparedStatement) =>
    (await statement.all<Entry>()).results.map(shown);
  const [sources, failures, alarms, fallbacks, logs, realRequests] = await Promise.all([
    read(DB.prepare(SOURCES).bind(JSON.stringify(historiesOf(SEED_CATALOG)))),
    readFailures(DB, daysBefore(now, 7)),
    read(DB.prepare(ALARMS)),
    readFallbacks(PAGES, daysBefore(now, 7)),
    readFindings(DB, daysBefore(now, 7)),
    readRealRequests(DB),
  ]);
  return { sources, failures, alarms, fallbacks, logs, realRequests };
}

const daysBefore = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS).toISOString();

/** Puts a row such as "openai bill", "refused: HTTP 503" into the words of the pages. */
const shown = ({ subject, detail, at }: Entry): Entry => ({
  subject: subject.replace(/^[\w-]+/, (id) => NAMES.get(id) ?? id),
  detail: capitalized(detail).replaceAll("'", "’"),
  at,
});

/** What failed at the sources since the given time, with how often it did. */
async function readFailures(db: D1Database, since: string): Promise<Entry[]> {
  const { results } = await db.prepare(FAILURES).bind(since).all<Entry & { times: number }>();
  return results.map(({ times, ...failure }) => {
    const entry = shown(failure);
    return { ...entry, detail: failed(entry.detail, times) };
  });
}

/** The times after the given one at which the public site showed its default look. */
async function readFallbacks(pages: KVNamespace, after: string): Promise<Entry[]> {
  const subject = nameOfLook(DEFAULTS.look);
  const fallback = (at: string | null): Entry => ({ subject, detail: "", at });
  try {
    const times = (await pages.get<string[]>(FALLBACKS_KEY, "json")) ?? [];
    return times.filter((at) => at > after).map(fallback);
  } catch (error) {
    console.error("The fallbacks can't be read.", error);
    return [fallback(null)];
  }
}

/** What the log scan has found since the given time. */
async function readFindings(db: D1Database, since: string): Promise<Entry[]> {
  const { results } = await db
    .prepare(FINDINGS)
    .bind(since)
    .all<Pick<Finding, "worker" | "level" | "message" | "count" | "lastAt">>();
  return results.map(({ worker, level, message, count, lastAt }) => ({
    subject: inert(message),
    detail: COPY.console.logs.entry(level, worker, count),
    at: lastAt,
  }));
}

type RealRequest = { provider: string; model: string; at: string } & (
  { problem: string } | { problem: null; ms: number; tokens: number | null }
);

/** The last real request to each provider, with what its answer took or why none came. */
async function readRealRequests(db: D1Database): Promise<Entry[]> {
  const { results } = await db.prepare(REAL_REQUESTS).all<RealRequest>();
  return results.map((request) =>
    shown({
      subject: `${request.provider}, ${request.model}`,
      detail: request.problem === null ? answer(request.ms, request.tokens) : request.problem,
      at: request.at,
    }),
  );
}
