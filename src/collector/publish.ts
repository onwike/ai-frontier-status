import { lastCascade, type RatedIncident } from "../domain/cascade.ts";
import type { Catalog } from "../domain/catalog.ts";
import { componentsBehind, noticesOn, ownChange, type PageNotice } from "../domain/notices.ts";
import type { State } from "../domain/state.ts";
import {
  BOARD_KEY,
  LETTERS,
  SLOT_MS,
  type Hours,
  type PageData,
  type Stretch,
} from "../pages/data.ts";
import { lastNotices } from "./notices.ts";
import { latestProbes } from "./probe.ts";
import { currentSettings } from "./settings.ts";
import { lastReadings } from "./store.ts";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** A reading counts for 15 minutes, so the first minutes of the last day need the slots before it. */
const SLOTS = (DAY_MS + 15 * 60_000) / SLOT_MS + 1;

/** Writes everything the pages show into one entry, so a page never mixes two runs. */
export async function publish(
  db: D1Database,
  pages: KVNamespace,
  catalog: Catalog,
  now: Date,
): Promise<void> {
  await pages.put(BOARD_KEY, JSON.stringify(await pageData(db, catalog, now)));
}

export async function pageData(db: D1Database, catalog: Catalog, now: Date): Promise<PageData> {
  const references = [
    ...catalog.providers.flatMap(({ id, products }) => [id, ...idsUnder(id, products)]),
    ...catalog.platforms.flatMap(({ id, parts }) => [id, ...idsUnder(id, parts)]),
  ];
  const settings = await currentSettings(db);
  const polledAt = await lastPoll(db);
  return {
    catalog,
    polledAt,
    began: await beginning(db, catalog, polledAt, now),
    readings: await namedReadings(db, catalog),
    slots: await lastDay(db, references, now),
    probes: await probeRecords(db, now),
    requests: settings["real-requests"] ? await requestRecords(db, catalog, now) : {},
    hours: await finishedHours(db, references, now),
    days: await finishedDays(db, catalog, now),
    ...(await lastIncidents(db, catalog, now)),
    ...(await endedCascade(db, catalog)),
  };
}

const idsUnder = (owner: string, items: readonly { id: string }[]): string[] =>
  items.map(({ id }) => `${owner}/${id}`);

const daysBefore = (now: Date, days: number): string =>
  new Date(now.getTime() - days * DAY_MS).toISOString();
const dayBefore = (now: Date, days: number): string => daysBefore(now, days).slice(0, 10);

/** When the last poll that is over finished. */
export const lastPoll = (db: D1Database): Promise<string | null> =>
  db
    .prepare(
      `SELECT finished_at FROM polls WHERE finished_at IS NOT NULL
       ORDER BY scheduled_at DESC LIMIT 1`,
    )
    .first<string>("finished_at");

/** When the polls began and whose figures begin with them, while there are any from before that day. */
async function beginning(
  db: D1Database,
  { providers, platforms }: Catalog,
  polledAt: string | null,
  now: Date,
): Promise<NonNullable<PageData["began"]> | null> {
  if (polledAt === null) return null;
  // The job is on record from its first run or the watchdog's first look on, whichever came first.
  const job = db.prepare("SELECT watched_from FROM jobs WHERE name = 'poll'");
  const at = (await job.first<string>("watched_from")) ?? polledAt;
  const { results } = await db
    .prepare(
      `SELECT reference, min(day) AS first FROM days
       WHERE reference IN (SELECT value FROM json_each(?)) AND day >= ? AND known_ms > 0
       GROUP BY reference`,
    )
    .bind(JSON.stringify([...providers, ...platforms].map(({ id }) => id)), dayBefore(now, 364))
    .all<{ reference: string; first: string }>();
  const day = at.slice(0, 10);
  if (!results.some(({ first }) => first < day)) return null;
  return {
    at,
    first: results.filter(({ first }) => first === day).map(({ reference }) => reference),
  };
}

/** The last readings of the catalog's feeds, cut down to the components that it names. */
async function namedReadings(db: D1Database, catalog: Catalog): Promise<PageData["readings"]> {
  const { pages, providers, platforms } = catalog;
  const tracked = [
    ...providers.flatMap(({ products }) => products),
    ...platforms.flatMap(({ parts }) => parts),
  ];
  const named = new Set(
    tracked.flatMap(({ page, components }) =>
      components.flatMap((component) =>
        (pages[component.page ?? page]?.feeds ?? []).map(({ url }) => `${url} ${component.id}`),
      ),
    ),
  );
  return Object.fromEntries(
    [...(await lastReadings(db))].map(([url, { readAt, reading }]) => [
      url,
      {
        readAt: readAt.toISOString(),
        states: [...reading.states].filter(([id]) => named.has(`${url} ${id}`)),
        unnamed: reading.unnamed,
      },
    ]),
  );
}

/** The state and the response time in each slot of the last day. */
async function lastDay(
  db: D1Database,
  references: readonly string[],
  now: Date,
): Promise<PageData["slots"]> {
  const since = new Date((Math.floor(now.getTime() / SLOT_MS) - SLOTS + 1) * SLOT_MS);
  const states = await db
    .prepare(
      `SELECT reference, scheduled_at AS at, state FROM states
       WHERE reference IN (SELECT value FROM json_each(?)) AND scheduled_at >= ?`,
    )
    .bind(JSON.stringify(references), since.toISOString())
    .all<{ reference: string; at: string; state: State }>();
  const responses = await db
    .prepare(
      "SELECT reference, scheduled_at AS at, answered_ms FROM probes WHERE scheduled_at >= ?",
    )
    .bind(since.toISOString())
    .all<{ reference: string; at: string; answered_ms: number | null }>();
  const letters = inSlots(states.results, since, "-", ({ state }) => LETTERS[state]);
  return {
    since: since.toISOString(),
    states: Object.fromEntries([...letters].map(([reference, line]) => [reference, line.join("")])),
    responses: Object.fromEntries(
      inSlots(responses.results, since, null, ({ answered_ms }) => answered_ms),
    ),
  };
}

/** One value for each slot of the last day, under each reference. */
function inSlots<R extends { reference: string; at: string }, V>(
  rows: readonly R[],
  since: Date,
  empty: V,
  read: (row: R) => V,
): Map<string, V[]> {
  const lines = new Map<string, V[]>();
  for (const row of rows) {
    const line = lines.get(row.reference) ?? Array.from({ length: SLOTS }, () => empty);
    line[Math.floor((Date.parse(row.at) - since.getTime()) / SLOT_MS)] = read(row);
    lines.set(row.reference, line);
  }
  return lines;
}

async function probeRecords(db: D1Database, now: Date): Promise<PageData["probes"]> {
  const latest = await latestProbes(db, now);
  const { results } = await db
    .prepare(
      `SELECT reference, sum(asked) AS asked, sum(answered) AS answered FROM probe_days
       WHERE day >= ? GROUP BY reference`,
    )
    .bind(dayBefore(now, 29))
    .all<{ reference: string; asked: number; answered: number }>();
  return Object.fromEntries(
    results.map(({ reference, asked, answered }) => {
      const probes = latest.get(reference);
      const last = probes ? { at: probes.at.toISOString(), results: probes.results } : null;
      return [reference, { latest: last, asked, answered }];
    }),
  );
}

/** The real requests of the last 24 hours with a known outcome. */
async function requestRecords(
  db: D1Database,
  { providers }: Catalog,
  now: Date,
): Promise<NonNullable<PageData["requests"]>> {
  // Beside max(), SQLite takes the other columns from the row with the latest hour.
  const { results } = await db
    .prepare(
      `SELECT provider, max(hour), sent_at AS at, iif(answered, answered_ms, NULL) AS ms,
         count(*) AS asked, sum(answered) AS answered
       FROM real_requests WHERE provider IN (SELECT value FROM json_each(?)) AND hour >= ?
       AND answered IS NOT NULL GROUP BY provider`,
    )
    .bind(JSON.stringify(providers.map(({ id }) => id)), daysBefore(now, 1))
    .all<{ provider: string; at: string; ms: number | null; asked: number; answered: number }>();
  return Object.fromEntries(
    results.map(({ provider, at, ms, asked, answered }) => [provider, { at, ms, asked, answered }]),
  );
}

/** The finished hours with a reading of the last 31 days. Hours in a row that went alike come as one. */
async function finishedHours(
  db: D1Database,
  references: readonly string[],
  now: Date,
): Promise<PageData["hours"]> {
  const { results } = await db
    .prepare(
      `SELECT reference, hour AS "from", normal_ms AS normal, down_ms AS down, known_ms AS known
       FROM hours WHERE reference IN (SELECT value FROM json_each(?)) AND hour >= ? AND hour < ?
       AND known_ms > 0 ORDER BY reference, hour`,
    )
    .bind(JSON.stringify(references), daysBefore(now, 31), now.toISOString().slice(0, 13))
    .all<Stretch & { reference: string }>();
  const hours: PageData["hours"] = {};
  for (const { reference, ...hour } of results) {
    const runs = (hours[reference] ??= []);
    const last = runs.at(-1);
    if (last && goesOn(last, hour)) last.hours += 1;
    else runs.push({ ...hour, hours: 1 });
  }
  return hours;
}

/** Whether the hour comes right after the others and went like them. */
const goesOn = (run: Hours, hour: Stretch): boolean =>
  Date.parse(run.from) + run.hours * HOUR_MS === Date.parse(hour.from) &&
  run.normal === hour.normal &&
  run.down === hour.down &&
  run.known === hour.known;

/** The finished days of the last 12 months, all providers together. */
async function finishedDays(db: D1Database, catalog: Catalog, now: Date): Promise<Stretch[]> {
  const { results } = await db
    .prepare(
      `SELECT day || 'T00:00:00.000Z' AS "from", sum(normal_ms) AS normal, sum(down_ms) AS down,
         sum(known_ms) AS known
       FROM days WHERE reference IN (SELECT value FROM json_each(?)) AND day >= ? AND day < ?
       GROUP BY day ORDER BY day`,
    )
    .bind(
      JSON.stringify(catalog.providers.map(({ id }) => id)),
      dayBefore(now, 364),
      dayBefore(now, 0),
    )
    .all<Stretch>();
  return results;
}

/** The incidents, what the status pages wrote about them, and when each reference last changed. */
async function lastIncidents(
  db: D1Database,
  catalog: Catalog,
  now: Date,
): Promise<Pick<PageData, "incidents" | "notices" | "ended" | "changed">> {
  const { results } = await db
    .prepare(
      `SELECT reference, opened_at AS openedAt, closed_at AS closedAt, worst FROM incidents
       WHERE closed_at IS NULL OR closed_at >= ? ORDER BY opened_at DESC, reference`,
    )
    .bind(daysBefore(now, 31))
    .all<PageData["incidents"][number]>();
  const all = await lastNotices(db, results.at(-1)?.openedAt ?? now.toISOString());
  const components = componentsBehind(catalog);
  const notices: PageData["notices"] = {};
  const incidents = results.map((incident) => {
    const told = noticesOn(incident, components.get(incident.reference) ?? [], all);
    if (told === null) return incident;
    const keys = told.notices.map(({ page, id, title, steps }) => {
      notices[`${page} ${id}`] = { title, steps };
      return `${page} ${id}`;
    });
    return { ...incident, told: { title: told.title, notices: keys } };
  });
  const ended = await lastEnds(db);
  return { incidents, notices, ended, changed: await ownChanges(db, catalog, results, ended, all) };
}

/**
 * When each provider and product last changed, by the notices on the last one of its incidents. They
 * don't say when it came back to its status page after that.
 */
async function ownChanges(
  db: D1Database,
  { pages, providers }: Catalog,
  incidents: PageData["incidents"],
  ended: PageData["ended"],
  notices: readonly PageNotice[],
): Promise<Record<string, string>> {
  const components = componentsBehind({ providers, platforms: [] });
  const last = new Map(incidents.toReversed().map((incident) => [incident.reference, incident]));
  const changes = [...last.values()].flatMap((incident) => {
    if (incident.closedAt !== null && incident.closedAt !== ended[incident.reference]) return [];
    const told = noticesOn(incident, components.get(incident.reference) ?? [], notices);
    if (told === null) return [];
    const feeds = told.notices.flatMap(({ page }) => pages[page]?.feeds ?? []);
    return [{ incident, told: told.notices, urls: feeds.map(({ url }) => url) }];
  });
  const { results } = await db
    .prepare(
      `SELECT value ->> 'reference' AS reference,
         (SELECT gathered_at FROM gathers
          WHERE scheduled_at < coalesce(change.value ->> 'closedAt', change.value ->> 'openedAt')
            AND outcome = 'read' AND url IN (SELECT value FROM json_each(change.value, '$.urls'))
          ORDER BY scheduled_at DESC LIMIT 1) AS lastRead
       FROM json_each(?) AS change`,
    )
    .bind(JSON.stringify(changes.map(({ incident, urls }) => ({ ...incident, urls }))))
    .all<{ reference: string; lastRead: string | null }>();
  const reads = new Map(results.map(({ reference, lastRead }) => [reference, lastRead]));
  return Object.fromEntries(
    changes.flatMap(({ incident, told }) => {
      const at = ownChange(incident, told, reads.get(incident.reference) ?? null);
      return at === null ? [] : [[incident.reference, at]];
    }),
  );
}

/**
 * When the last incident of each reference ended, or when it came back to its status page if that was
 * later. One that isn't back yet has no time.
 */
async function lastEnds(db: D1Database): Promise<PageData["ended"]> {
  const { results } = await db
    .prepare(
      `SELECT reference, max(at) AS at FROM (
         SELECT reference, closed_at AS at FROM incidents WHERE closed_at IS NOT NULL
         UNION ALL SELECT reference, back_at FROM absences
       ) GROUP BY reference HAVING count(at) = count(*)`,
    )
    .all<{ reference: string; at: string }>();
  return Object.fromEntries(results.map(({ reference, at }) => [reference, at]));
}

async function endedCascade(db: D1Database, catalog: Catalog): Promise<Pick<PageData, "cascade">> {
  const { results } = await db
    .prepare("SELECT reference, opened_at AS openedAt, closed_at AS closedAt, worst FROM incidents")
    .all<RatedIncident>();
  const cascade = lastCascade(catalog, results);
  return cascade === null ? {} : { cascade };
}
