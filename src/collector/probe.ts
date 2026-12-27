import type { Catalog } from "../domain/catalog.ts";
import { FAILED_PROBES_FOR_DOWN, type Probe } from "../domain/probes.ts";
import { AT_ONCE, HEADERS, inTurn, TIMEOUT_MS, type GatherOptions } from "./gather.ts";

/** The headers that tell a limit on public access from a sign-in. */
const KEPT_HEADERS = ["cf-mitigated", "content-type"];

/** Once the newest result is older than this, the results no longer say anything about now. */
const CURRENT_MINUTES = 15;
/** How far back the results before the newest one may lie. */
const RECENT_MINUTES = 30;

/** Asks each product's public address once, saves the answers and counts them for the day. */
export async function probeAll(
  db: D1Database,
  { providers }: Catalog,
  scheduledAt: Date,
  options: GatherOptions,
): Promise<void> {
  const targets = providers.flatMap(({ id: provider, products }) =>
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
    `INSERT INTO probe_days (reference, day, asked, answered)
     SELECT reference, ?1, count(*), count(status) FROM probes
     WHERE scheduled_at >= ?1 AND scheduled_at < ?1 || 'T24' GROUP BY reference
     ON CONFLICT (reference, day) DO UPDATE SET asked = excluded.asked, answered = excluded.answered`,
  );
  await db.batch([
    ...results.map(({ reference, probe, ms }) =>
      insert.bind(
        scheduledAt.toISOString(),
        reference,
        probe?.status ?? null,
        JSON.stringify(probe?.headers ?? {}),
        ms,
      ),
    ),
    count.bind(scheduledAt.toISOString().slice(0, 10)),
  ]);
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

/** The newest probes of each product, oldest first, as the board reads them. */
export async function currentProbes(db: D1Database, now: Date): Promise<Map<string, Probe[]>> {
  const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT reference, status, headers FROM (
         SELECT *, row_number() OVER (PARTITION BY reference ORDER BY scheduled_at DESC) AS place,
           max(scheduled_at) OVER (PARTITION BY reference) AS newest
         FROM probes WHERE scheduled_at >= ?
       ) WHERE place <= ? AND newest >= ? ORDER BY scheduled_at`,
    )
    .bind(before(RECENT_MINUTES), FAILED_PROBES_FOR_DOWN, before(CURRENT_MINUTES))
    .all<{ reference: string; status: number | null; headers: string }>();
  const probes = new Map<string, Probe[]>();
  for (const { reference, status, headers } of results) {
    const parsed = JSON.parse(headers) as Record<string, string>;
    const probe = status === null ? null : { status, headers: parsed };
    probes.set(reference, [...(probes.get(reference) ?? []), probe]);
  }
  return probes;
}
