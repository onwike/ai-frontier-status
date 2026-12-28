import { flaggedCascades, type Incident } from "../domain/cascade.ts";
import type { Catalog } from "../domain/catalog.ts";
import { componentsBehind, isConfirmed } from "../domain/notices.ts";
import { officialStates, trustedFeeds } from "../domain/official.ts";
import {
  percentOf,
  pollWindow,
  silencesIn,
  WINDOW_DAYS,
  type Silence,
} from "../domain/reliability.ts";
import { SLOT_MS } from "../pages/data.ts";
import type { Accuracy, UnknownStates } from "../pages/engineering-data.ts";
import { lastNotices, lastReads } from "./notices.ts";

const DAY_MS = 86_400_000;

/** The figures on the board's accuracy over the last 30 days (UTC), with today. */
export async function accuracyOf(db: D1Database, catalog: Catalog, now: Date): Promise<Accuracy> {
  const day = new Date(now.getTime() - (WINDOW_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  const from = `${day}T00:00:00.000Z`;
  const cascades = await cascadesSince(db, catalog, from);
  return {
    window: { days: WINDOW_DAYS, from, to: now.toISOString() },
    computedAt: now.toISOString(),
    probes: await probesSince(db, catalog, from),
    unknown: await unknownSince(db, catalog, from, now),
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

/** The names of the outcomes that the record puts into other words. */
const NAMES: Readonly<Partial<Record<string, string>>> = {
  refused: "HTTP error",
  unreachable: "no connection",
  malformed: "unknown format",
};

/** The Unknown states of the products by cause: what the first feed of a product answered at that poll. */
const CAUSES = `
  SELECT coalesce(outcome, 'no feed') AS cause, count(*) AS states
  FROM json_each(?1) AS products
  JOIN states ON states.reference = products.value ->> 'reference' AND state = 'Unknown'
    AND states.scheduled_at >= ?2 AND states.scheduled_at < ?3
  LEFT JOIN gathers ON gathers.scheduled_at = states.scheduled_at
    AND gathers.url = products.value ->> 'feed' AND outcome <> 'read'
  GROUP BY cause`;

async function unknownSince(
  db: D1Database,
  catalog: Catalog,
  start: string,
  now: Date,
): Promise<UnknownStates> {
  const products = catalog.providers.flatMap(({ id: provider, products }) =>
    products.map(({ id, page }) => ({
      reference: `${provider}/${id}`,
      feed: trustedFeeds(catalog.pages[page])[0]?.url,
    })),
  );
  const { window, silences } = await pollsSince(db, start, now);
  const recorded = await db
    .prepare(
      `SELECT count(*) AS states FROM states
       WHERE reference IN (SELECT value ->> 'reference' FROM json_each(?))
         AND scheduled_at >= ? AND scheduled_at < ?`,
    )
    .bind(JSON.stringify(products), ...window)
    .first<number>("states");
  const { results: found } = await db
    .prepare(CAUSES)
    .bind(JSON.stringify(products), ...window)
    .all<{ cause: string; states: number }>();
  const unread = officialStates(catalog, new Map(), now);
  const lost = products.filter(({ reference }) => unread.get(reference) === "Unknown");
  const missed = await missedStates(db, silences, products, lost);
  const causes = [...found, { cause: "missed poll", states: missed.unknown }]
    .map(({ cause, states }) => ({ cause: NAMES[cause] ?? cause, states }))
    .filter(({ states }) => states > 0)
    .toSorted((one, other) => other.states - one.states);
  const states = (recorded ?? 0) + missed.states;
  const unknown = causes.reduce((sum, cause) => sum + cause.states, 0);
  return {
    states,
    unknown,
    percent: percentOf(unknown, states, 2),
    causes: causes.map((one) => ({ ...one, percent: percentOf(one.states, states, 2) ?? 0 })),
  };
}

/** The times between which polls were due since the start, and when the last readings were too old. */
async function pollsSince(
  db: D1Database,
  start: string,
  now: Date,
): Promise<{ window: string[]; silences: Silence[] }> {
  const first = await db.prepare("SELECT min(scheduled_at) AS at FROM polls").first<string>("at");
  const due = pollWindow(Date.parse(first ?? now.toISOString()), now.getTime(), SLOT_MS);
  const from = Math.max(due.from, Date.parse(start));
  const window = [from, due.to].map((time) => new Date(time).toISOString());
  const { results: polls } = await db
    .prepare(
      `SELECT scheduled_at AS at FROM polls
       WHERE finished_at IS NOT NULL AND scheduled_at < ?2 AND scheduled_at >= coalesce(
         (SELECT max(scheduled_at) FROM polls WHERE finished_at IS NOT NULL AND scheduled_at < ?1), ?1)
       ORDER BY scheduled_at`,
    )
    .bind(...window)
    .all<{ at: string }>();
  const times = polls.map(({ at }) => Date.parse(at));
  return { window, silences: silencesIn(times, { from, to: due.to }, SLOT_MS) };
}

/** The states that no poll set, by the products of the poll before, and those of them that read Unknown. */
async function missedStates(
  db: D1Database,
  silences: readonly Silence[],
  products: readonly { reference: string }[],
  lost: readonly { reference: string }[],
): Promise<{ states: number; unknown: number }> {
  const missed = await db
    .prepare(
      `SELECT coalesce(sum(silence.value ->> 'slots'), 0) AS states,
         coalesce(sum((silence.value ->> 'slots') * (reference IN
           (SELECT value ->> 'reference' FROM json_each(?3)))), 0) AS unknown
       FROM json_each(?1) AS silence
       CROSS JOIN json_each(?2) AS product
       CROSS JOIN states ON reference = product.value ->> 'reference'
         AND scheduled_at = silence.value ->> 'after'`,
    )
    .bind(
      JSON.stringify(
        silences.map(({ after, slots }) => ({ after: new Date(after).toISOString(), slots })),
      ),
      JSON.stringify(products),
      JSON.stringify(lost),
    )
    .first<{ states: number; unknown: number }>();
  return missed ?? { states: 0, unknown: 0 };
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
