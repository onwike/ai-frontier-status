import type { GatherOptions } from "./gather.ts";
import { slot } from "./sends.ts";
import { currentSettings } from "./settings.ts";
import type { Alarm } from "./watchdog.ts";

const TIME_ZONE = "America/New_York";
/** The hour in New York at which the day's digest closes. */
const DIGEST_HOUR = 8;
const TIMEOUT_MS = 10_000;

export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

type Row = Alarm & { raised_at: string; cleared_at: string | null };

/**
 * Closes the day's digest once its hour has come and sends it, if it holds an alarm. A failed send is
 * tried again until the mail service's day ends, which is midnight UTC.
 */
export async function sendDigest(db: D1Database, mail: Mail, now: Date): Promise<void> {
  const { day, hour } = newYork(now);
  if (hour < DIGEST_HOUR || now.toISOString().slice(0, 10) !== day) return;
  if (!(await currentSettings(db))["alarm-emails"]) return;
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
  await send(mail, day, await alarmsOf(db, day, digest.closed_at));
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

export function digestEmail(
  day: string,
  alarms: readonly Row[],
): { subject: string; text: string } {
  const count = alarms.length === 1 ? "1 alarm" : `${String(alarms.length)} alarms`;
  const lines = alarms.map(({ kind, subject, raised_at, cleared_at }) => {
    const end = cleared_at === null ? "still open" : `cleared ${inNewYork(cleared_at)}`;
    return `${kind}: ${subject}\nRaised ${inNewYork(raised_at)}, ${end}`;
  });
  return { subject: `AI Frontier Status Alarm: ${count}, ${day}`, text: lines.join("\n\n") };
}

const inNewYork = (time: string): string =>
  new Date(time).toLocaleString("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

async function send(mail: Mail, day: string, alarms: readonly Row[]): Promise<void> {
  const response = await mail.fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${mail.apiKey}`,
      "content-type": "application/json",
      // The mail service sends one email for a key, however often a failed run tries again.
      "idempotency-key": `alarm-digest-${day}`,
    },
    body: JSON.stringify({
      from: "AI Frontier Status <onboarding@resend.dev>",
      to: [mail.recipient],
      ...digestEmail(day, alarms),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The mail service answered HTTP ${String(response.status)}.`);
}

function newYork(now: Date): { day: string; hour: number } {
  const [day = "", hour = ""] = now.toLocaleString("sv-SE", { timeZone: TIME_ZONE }).split(/[ :]/);
  return { day, hour: Number(hour) };
}
