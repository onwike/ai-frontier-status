import type { Catalog } from "../domain/catalog.ts";
import { inWords } from "../domain/posture.ts";
import { subjectsIn } from "../pages/alarms.ts";
import { capitalized } from "../pages/sentences.ts";
import { ALARM_PREFIX, send, type Email, type Mail } from "./mail.ts";
import { slot } from "./sends.ts";
import { currentSettings } from "./settings.ts";
import type { Alarm } from "./watchdog.ts";

const TIME_ZONE = "America/New_York";
/** The folder with a page for each kind of alarm. */
const RUNBOOKS = "https://github.com/onwike/ai-frontier-status/blob/main/docs/runbooks";

type Row = Alarm & { raised_at: string; cleared_at: string | null };

/**
 * Closes the day's digest once its hour has come and sends it, if it holds an alarm. A failed send is
 * tried again until the mail service's day ends, which is midnight UTC.
 */
export async function sendDigest(
  db: D1Database,
  mail: Mail,
  catalog: Catalog,
  now: Date,
): Promise<void> {
  const settings = await currentSettings(db);
  const { day, hour } = newYork(now);
  if (!settings["alarm-emails"] || hour < settings["digest-hour"]) return;
  if (now.toISOString().slice(0, 10) !== day) return;
  await closeDigest(db, day, now);
  const digest = await db
    .prepare(
      `SELECT closed_at, slot_taken FROM digests
       WHERE day = ? AND sent_at IS NULL AND EXISTS (SELECT 1 FROM alarms WHERE digest = day)`,
    )
    .bind(day)
    .first<{ closed_at: string; slot_taken: number }>();
  if (digest === null) return;
  if (digest.slot_taken === 0 && !(await takeDigestSlot(db, day, now))) return;
  const alarms = await alarmsOf(db, day, digest.closed_at);
  await send(mail, `alarm-digest-${day}`, digestEmail(day, alarms, subjectsIn(catalog)));
  await db
    .prepare("UPDATE digests SET sent_at = ? WHERE day = ?")
    .bind(now.toISOString(), day)
    .run();
}

/** Moves every alarm on the board's own health that no email has carried yet into the day's digest. */
async function closeDigest(db: D1Database, day: string, now: Date): Promise<void> {
  await db.batch([
    db
      .prepare("INSERT INTO digests (day, closed_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
      .bind(day, now.toISOString()),
    db
      .prepare(
        `UPDATE alarms SET digest = ?1 WHERE kind <> 'missing component'
         AND (digest IS NULL OR digest IN (SELECT day FROM digests WHERE day < ?1 AND sent_at IS NULL))
         AND raised_at <= (SELECT closed_at FROM digests WHERE day = ?1)`,
      )
      .bind(day),
  ]);
}

/** Takes the day's slot and notes it in the same transaction. */
async function takeDigestSlot(db: D1Database, day: string, now: Date): Promise<boolean> {
  const [, noted] = await db.batch([
    slot(db, "alarm", now),
    db.prepare("UPDATE digests SET slot_taken = 1 WHERE day = ? AND changes() = 1").bind(day),
  ]);
  return noted?.meta.changes === 1;
}

/** The alarms as they stood when the digest closed, so a second try sends the same words. */
async function alarmsOf(db: D1Database, day: string, closedAt: string): Promise<Row[]> {
  const { results } = await db
    .prepare(
      `SELECT kind, subject, raised_at, CASE WHEN cleared_at <= ? THEN cleared_at END AS cleared_at
       FROM alarms WHERE digest = ? ORDER BY raised_at, kind, subject`,
    )
    .bind(closedAt, day)
    .all<Row>();
  return results;
}

/** The alarms in the words of the site. Those that read the same stand there once. */
export function digestEmail(
  day: string,
  alarms: readonly Row[],
  names: ReadonlyMap<string, string>,
): Email {
  const lines = alarms.map(({ kind, subject, raised_at, cleared_at }) => {
    const end = cleared_at === null ? "still open" : `cleared ${inNewYork(cleared_at)}`;
    const runbook = `${RUNBOOKS}/${kind.replaceAll(" ", "-")}.md`;
    return `${capitalized(kind)}, ${names.get(subject) ?? subject}\nRaised ${inNewYork(raised_at)}, ${end}\nRunbook: ${runbook}`;
  });
  const told = [...new Set(lines)];
  const count = `${inWords(told.length)} alarm${told.length === 1 ? "" : "s"}`;
  return { subject: `${ALARM_PREFIX}${count}, ${day}`, text: told.join("\n\n") };
}

/** "Dec 27, 1:02 AM EST" */
export const inNewYork = (time: string): string =>
  new Date(time).toLocaleString("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

/** The day and the hour in New York. */
export function newYork(now: Date): { day: string; hour: number } {
  const [day = "", hour = ""] = now.toLocaleString("sv-SE", { timeZone: TIME_ZONE }).split(/[ :]/);
  return { day, hour: Number(hour) };
}
