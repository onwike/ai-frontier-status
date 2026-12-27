import type { Catalog } from "../domain/catalog.ts";
import { isFresh } from "../domain/freshness.ts";
import type { Polls } from "../domain/official.ts";
import { feedsOf } from "./gather.ts";
import { lastReadings } from "./store.ts";

export interface Alarm {
  kind: "frozen poll" | "missing source" | "stale source" | "missing component";
  /** The feed's address, the component's name with its page, or "collector". */
  subject: string;
}

interface LastPoll {
  scheduledAt: Date;
  /** The feeds it has an entry for. */
  gathered: ReadonlySet<string>;
}

/** What is wrong with the board itself. A frozen poll explains everything else, so it stands alone. */
export function findAlarms(
  catalog: Catalog,
  last: LastPoll | null,
  polls: Polls,
  now: Date,
): Alarm[] {
  if (last === null || !isFresh(last.scheduledAt, now)) {
    return [{ kind: "frozen poll", subject: "collector" }];
  }
  const feeds = feedsOf(catalog).map(({ url }) => url);
  const stale = feeds.filter((url) => {
    const poll = polls.get(url);
    return poll === undefined || !isFresh(poll.readAt, now);
  });
  return [
    ...feeds
      .filter((url) => !last.gathered.has(url))
      .map((subject): Alarm => ({ kind: "missing source", subject })),
    ...stale.map((subject): Alarm => ({ kind: "stale source", subject })),
    ...missingComponents(catalog, polls, now),
  ];
}

/** Components of the catalog that no fresh feed of their page lists, for pages that list all of theirs. */
function missingComponents(
  { pages, providers, platforms }: Catalog,
  polls: Polls,
  now: Date,
): Alarm[] {
  const tracked = [
    ...providers.flatMap(({ products }) => products),
    ...platforms.flatMap(({ parts }) => parts),
  ];
  const missing = tracked.flatMap(({ page: own, components }) =>
    components.flatMap(({ id, name, page = own }) => {
      const readings = (pages[page]?.feeds ?? []).flatMap(({ url }) => {
        const poll = polls.get(url);
        return poll && isFresh(poll.readAt, now) ? [poll.reading] : [];
      });
      const listed = readings.some(({ states }) => states.has(id));
      return !listed && readings[0]?.unnamed === "Not listed" ? [`${name} (${id}) on ${page}`] : [];
    }),
  );
  return [...new Set(missing)].map((subject) => ({ kind: "missing component", subject }));
}

/** Raises what is new, clears what is over, and says whether the poll is running. */
export async function watch(db: D1Database, catalog: Catalog, now: Date): Promise<boolean> {
  const found = findAlarms(catalog, await lastPoll(db), await lastReadings(db), now);
  const frozen = found.some(({ kind }) => kind === "frozen poll");
  const at = now.toISOString();
  const { results: open } = await db
    .prepare("SELECT kind, subject FROM alarms WHERE cleared_at IS NULL")
    .all<Alarm>();
  // Nothing is known about the sources while the poll is frozen, so their alarms stay as they are.
  const over = frozen ? [] : open.filter((alarm) => !found.some((f) => same(f, alarm)));
  const raise = db.prepare(
    "INSERT INTO alarms (kind, subject, raised_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
  );
  const clear = db.prepare(
    "UPDATE alarms SET cleared_at = ? WHERE kind = ? AND subject = ? AND cleared_at IS NULL",
  );
  const changes = [
    ...found.map(({ kind, subject }) => raise.bind(kind, subject, at)),
    ...over.map(({ kind, subject }) => clear.bind(at, kind, subject)),
  ];
  if (changes.length > 0) await db.batch(changes);
  return !frozen;
}

const same = (a: Alarm, b: Alarm) => a.kind === b.kind && a.subject === b.subject;

async function lastPoll(db: D1Database): Promise<LastPoll | null> {
  const scheduledAt = await db
    .prepare("SELECT max(scheduled_at) AS last FROM polls WHERE finished_at IS NOT NULL")
    .first<string | null>("last");
  if (scheduledAt === null) return null;
  const { results } = await db
    .prepare("SELECT url FROM gathers WHERE scheduled_at = ?")
    .bind(scheduledAt)
    .all<{ url: string }>();
  return { scheduledAt: new Date(scheduledAt), gathered: new Set(results.map(({ url }) => url)) };
}
