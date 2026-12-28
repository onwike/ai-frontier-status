import type { Catalog, StatusPage } from "../domain/catalog.ts";
import { HISTORY_READERS, type Notice } from "../domain/feeds/notices.ts";
import { componentsBehind, type PageNotice } from "../domain/notices.ts";
import { ask, AT_ONCE, inTurn, type GatherOptions } from "./gather.ts";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type History = NonNullable<StatusPage["history"]> & { page: string };

/** The histories of the catalog's status pages. */
export const historiesOf = ({ pages }: Catalog): History[] =>
  Object.entries(pages).flatMap(([page, { namedBy, history }]) =>
    namedBy !== null && history ? [{ page, ...history }] : [],
  );

/**
 * Reads what the status pages wrote about their incidents: at every call while the board has an
 * incident on the page and for an hour after it, and once a day otherwise.
 */
export async function readHistories(
  db: D1Database,
  catalog: Catalog,
  options: GatherOptions,
): Promise<void> {
  const due = await dueHistories(db, catalog, options.now());
  await inTurn(due, AT_ONCE, async ({ page, url, format }) => {
    const answer = await ask(url, HISTORY_READERS[format], options);
    if (answer.outcome === "read") await saveNotices(db, page, answer.reading, answer.at);
    else await noteProblem(db, page, `${answer.outcome}: ${answer.detail}`, answer.at);
  });
}

async function dueHistories(db: D1Database, catalog: Catalog, now: Date): Promise<History[]> {
  const { results: recent } = await db
    .prepare("SELECT DISTINCT reference FROM incidents WHERE closed_at IS NULL OR closed_at >= ?")
    .bind(new Date(now.getTime() - HOUR_MS).toISOString())
    .all<{ reference: string }>();
  const components = componentsBehind(catalog);
  const inTrouble = new Set(
    recent.flatMap(({ reference }) => (components.get(reference) ?? []).map(({ page }) => page)),
  );
  const read = await lastReads(db);
  return historiesOf(catalog).filter(({ page }) => {
    const readAt = read.get(page)?.readAt;
    return inTrouble.has(page) || !readAt || now.getTime() - Date.parse(readAt) >= DAY_MS;
  });
}

/** When each history was last read, and since when it has been asked. */
export async function lastReads(
  db: D1Database,
): Promise<Map<string, { readAt: string | null; watchedFrom: string }>> {
  const { results } = await db
    .prepare("SELECT page, read_at AS readAt, watched_from AS watchedFrom FROM histories")
    .all<{ page: string; readAt: string | null; watchedFrom: string }>();
  return new Map(results.map(({ page, ...times }) => [page, times]));
}

/** Keeps every notice for good. An open one that its page no longer lists ends with this reading. */
async function saveNotices(
  db: D1Database,
  page: string,
  notices: readonly Notice[],
  at: Date,
): Promise<void> {
  const listed = JSON.stringify(notices);
  await db.batch([
    db
      .prepare(
        `UPDATE notices SET ended_at = ?3, notice = json_set(notice, '$.endedAt', ?3)
         WHERE page = ?1 AND ended_at IS NULL
           AND id NOT IN (SELECT value ->> 'id' FROM json_each(?2))`,
      )
      .bind(page, listed, at.toISOString()),
    db
      .prepare(
        `INSERT INTO notices (page, id, ended_at, notice)
         SELECT ?1, value ->> 'id', value ->> 'endedAt', value FROM json_each(?2) WHERE true
         ON CONFLICT (page, id) DO UPDATE SET ended_at = excluded.ended_at, notice = excluded.notice`,
      )
      .bind(page, listed),
    db
      .prepare(
        `INSERT INTO histories (page, watched_from, read_at) VALUES (?1, ?2, ?2)
         ON CONFLICT (page) DO UPDATE SET read_at = excluded.read_at, problem = NULL`,
      )
      .bind(page, at.toISOString()),
  ]);
}

async function noteProblem(db: D1Database, page: string, problem: string, at: Date): Promise<void> {
  await db
    .prepare(
      `INSERT INTO histories (page, watched_from, problem) VALUES (?, ?, ?)
       ON CONFLICT (page) DO UPDATE SET problem = excluded.problem`,
    )
    .bind(page, at.toISOString(), problem)
    .run();
}

/** The notices that are open or ended since the given time. */
export async function lastNotices(db: D1Database, since: string): Promise<PageNotice[]> {
  const { results } = await db
    .prepare("SELECT page, notice FROM notices WHERE ended_at IS NULL OR ended_at >= ?")
    .bind(since)
    .all<{ page: string; notice: string }>();
  return results.map(({ page, notice }) => ({ ...(JSON.parse(notice) as Notice), page }));
}
