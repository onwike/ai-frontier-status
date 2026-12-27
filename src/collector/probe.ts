import type { Catalog } from "../domain/catalog.ts";
import { officialStates } from "../domain/official.ts";
import {
  agreement,
  currentClass,
  disagreement,
  FAILED_PROBES_FOR_DOWN,
  type LatestProbes,
  type Probe,
} from "../domain/probes.ts";
import { AT_ONCE, HEADERS, inTurn, TIMEOUT_MS, type GatherOptions } from "./gather.ts";
import { lastReadings } from "./store.ts";

/** The headers that tell a limit on public access from a sign-in. */
const KEPT_HEADERS = ["cf-mitigated", "content-type"];

/** Probes older than this no longer count beside the newest one. */
const RECENT_MINUTES = 30;

/**
 * Asks each product's public address once, saves the answers, holds them against the official states
 * and counts them for the day.
 */
export async function probeAll(
  db: D1Database,
  catalog: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
): Promise<void> {
  const targets = catalog.providers.flatMap(({ id: provider, products }) =>
    products.flatMap(({ id, probe }) =>
      probe === undefined ? [] : [{ reference: `${provider}/${id}`, url: probe }],
    ),
  );
  const results = await inTurn(targets, AT_ONCE, async ({ reference, url }) => ({
    reference,
    ...(await ask(url, options)),
  }));
  const insert = db.prepare(
    `INSERT INTO probes (scheduled_at, reference, status, headers, answered_ms)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  );
  const count = db.prepare(
    `INSERT INTO probe_days (reference, day, asked, answered, compared, agreed)
     SELECT reference, ?1, count(*), count(status), count(agrees), coalesce(sum(agrees), 0) FROM probes
     WHERE scheduled_at >= ?1 AND scheduled_at < ?1 || 'T24' GROUP BY reference
     ON CONFLICT (reference, day) DO UPDATE SET asked = excluded.asked, answered = excluded.answered,
       compared = excluded.compared, agreed = excluded.agreed`,
  );
  await db.batch(
    results.map(({ reference, probe, ms }) =>
      insert.bind(
        scheduledAt.toISOString(),
        reference,
        probe?.status ?? null,
        JSON.stringify(probe?.headers ?? {}),
        ms,
      ),
    ),
  );
  await db.batch([
    ...(await comparisons(db, catalog, scheduledAt, options.now())),
    count.bind(scheduledAt.toISOString().slice(0, 10)),
  ]);
}

/** The statements that note which probes agree with the official states, and what that begins or ends. */
async function comparisons(
  db: D1Database,
  catalog: Catalog,
  scheduledAt: Date,
  now: Date,
): Promise<D1PreparedStatement[]> {
  const states = officialStates(catalog, await lastReadings(db), now);
  const { results } = await db
    .prepare("SELECT reference FROM disagreements WHERE ended_at IS NULL")
    .all<{ reference: string }>();
  const open = new Set(results.map(({ reference }) => reference));
  const compare = db.prepare(
    "UPDATE probes SET agrees = ? WHERE scheduled_at = ? AND reference = ?",
  );
  const change = {
    begins: db.prepare(
      "INSERT INTO disagreements (started_at, reference) VALUES (?, ?) ON CONFLICT DO NOTHING",
    ),
    ends: db.prepare(
      "UPDATE disagreements SET ended_at = ? WHERE reference = ? AND ended_at IS NULL",
    ),
  };
  const at = scheduledAt.toISOString();
  return [...(await latestProbes(db, now))].flatMap(([reference, latest]) => {
    const agrees = agreement(states.get(reference) ?? "Unknown", currentClass(latest, now));
    if (agrees === null) return [];
    const event = disagreement(open.has(reference), agrees);
    return [
      compare.bind(agrees ? 1 : 0, at, reference),
      ...(event === null ? [] : [change[event].bind(at, reference)]),
    ];
  });
}

async function ask(
  url: string,
  { fetch, now, timeoutMs = TIMEOUT_MS }: GatherOptions,
): Promise<{ probe: Probe; ms: number | null }> {
  const start = now().getTime();
  try {
    const response = await fetch(url, {
      headers: HEADERS,
      cache: "no-store",
      // A redirect is an answer, and the page behind it belongs to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ms = now().getTime() - start;
    await response.body?.cancel();
    const headers = Object.fromEntries(
      [...response.headers].filter(([name]) => KEPT_HEADERS.includes(name)),
    );
    return { probe: { status: response.status, headers }, ms };
  } catch {
    return { probe: null, ms: null };
  }
}

/** The last probes of each product, as the board reads them. */
export async function latestProbes(db: D1Database, now: Date): Promise<Map<string, LatestProbes>> {
  const { results } = await db
    .prepare(
      `SELECT reference, scheduled_at, status, headers FROM (
         SELECT *, row_number() OVER (PARTITION BY reference ORDER BY scheduled_at DESC) AS place
         FROM probes WHERE scheduled_at >= ?
       ) WHERE place <= ? ORDER BY scheduled_at`,
    )
    .bind(new Date(now.getTime() - RECENT_MINUTES * 60_000).toISOString(), FAILED_PROBES_FOR_DOWN)
    .all<{ reference: string; scheduled_at: string; status: number | null; headers: string }>();
  const probes = new Map<string, LatestProbes>();
  for (const { reference, scheduled_at, status, headers } of results) {
    const parsed = JSON.parse(headers) as Record<string, string>;
    const probe = status === null ? null : { status, headers: parsed };
    const before = probes.get(reference)?.results ?? [];
    probes.set(reference, { at: new Date(scheduled_at), results: [...before, probe] });
  }
  return probes;
}
