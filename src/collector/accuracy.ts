import { flaggedCascades, type Incident } from "../domain/cascade.ts";
import type { Catalog } from "../domain/catalog.ts";
import { componentsBehind, isConfirmed } from "../domain/notices.ts";
import { percentOf, WINDOW_DAYS } from "../domain/reliability.ts";
import type { Accuracy } from "../pages/engineering-data.ts";
import { lastNotices, lastReads } from "./notices.ts";

const DAY_MS = 86_400_000;

/** How the probes and the cascades of the last 30 days (UTC), with today, held up. */
export async function accuracyOf(db: D1Database, catalog: Catalog, now: Date): Promise<Accuracy> {
  const day = new Date(now.getTime() - (WINDOW_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  const from = `${day}T00:00:00.000Z`;
  const cascades = await cascadesSince(db, catalog, from);
  return {
    window: { days: WINDOW_DAYS, from, to: now.toISOString() },
    computedAt: now.toISOString(),
    probes: await probesSince(db, catalog, from),
    cascades: {
      flagged: cascades.length,
      confirmed: cascades.filter(({ confirmed }) => confirmed).length,
      list: cascades,
    },
  };
}

async function probesSince(
  db: D1Database,
  catalog: Catalog,
  from: string,
): Promise<Accuracy["probes"]> {
  const products = catalog.providers.flatMap(({ id: provider, products }) =>
    products.map(({ id }) => `${provider}/${id}`),
  );
  const counts = await db
    .prepare(
      `WITH products AS (SELECT value FROM json_each(?1))
       SELECT coalesce(sum(compared), 0) AS compared, coalesce(sum(agreed), 0) AS agreed,
         (SELECT count(*) FROM disagreements
          WHERE reference IN products AND started_at >= ?2) AS disagreements
       FROM probe_days WHERE reference IN products AND day >= substr(?2, 1, 10)`,
    )
    .bind(JSON.stringify(products), from)
    .first<Omit<Accuracy["probes"], "agreementPercent">>();
  const { compared, agreed, disagreements } = counts ?? {
    compared: 0,
    agreed: 0,
    disagreements: 0,
  };
  return { compared, agreed, agreementPercent: percentOf(agreed, compared, 2), disagreements };
}

/** The cascades that the board flagged from its own polls, the newest first. */
async function cascadesSince(
  db: D1Database,
  catalog: Catalog,
  from: string,
): Promise<Accuracy["cascades"]["list"]> {
  const { results: incidents } = await db
    .prepare(
      `SELECT reference, opened_at AS openedAt, closed_at AS closedAt FROM incidents
       WHERE source = 'board' AND (closed_at IS NULL OR closed_at >= ?) ORDER BY opened_at DESC`,
    )
    .bind(from)
    .all<Incident>();
  const flagged = flaggedCascades(catalog, incidents);
  if (flagged.length === 0) return [];
  const notices = await lastNotices(db, incidents.at(-1)?.openedAt ?? from);
  const reads = await lastReads(db);
  const components = componentsBehind(catalog);
  const names = new Map(
    [...catalog.platforms, ...catalog.providers].map(({ id, name }) => [id, name]),
  );
  return flagged.map(({ cause, providers }) => ({
    startedAt: cause.openedAt,
    endedAt: cause.closedAt,
    platform: names.get(cause.reference) ?? cause.reference,
    providers: providers.map((id) => names.get(id) ?? id),
    confirmed: isConfirmed(cause, components.get(cause.reference) ?? [], notices, reads),
  }));
}
