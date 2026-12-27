import type { GatherOptions } from "./gather.ts";
import { takeSlot } from "./sends.ts";
import type { Alarm } from "./watchdog.ts";

/** The hour in New York at which the day's digest closes. */
const DIGEST_HOUR = 8;
const TIMEOUT_MS = 10_000;

export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

type Row = Alarm & { raised_at: string; cleared_at: string | null };

/** Closes the day's digest once its hour has come, and sends each closed digest that holds an alarm. */
export async function sendDigests(db: D1Database, mail: Mail, now: Date): Promise<void> {
  const { day, hour } = newYork(now);
  if (hour >= DIGEST_HOUR) await closeDigest(db, day, now);
  const { results } = await db
    .prepare(
      `SELECT day, closed_at, slot_taken FROM digests
       WHERE sent_at IS NULL AND EXISTS (SELECT 1 FROM alarms WHERE digest = day) ORDER BY day`,
    )
    .all<{ day: string; closed_at: string; slot_taken: number }>();
  for (const digest of results) {
    if (digest.slot_taken === 0) {
      if (!(await takeSlot(db, "alarm", now))) return;
      await db.prepare("UPDATE digests SET slot_taken = 1 WHERE day = ?").bind(digest.day).run();
    }
    await send(mail, digest.day, await alarmsOf(db, digest.day, digest.closed_at));
    await db
      .prepare("UPDATE digests SET sent_at = ? WHERE day = ?")
      .bind(now.toISOString(), digest.day)
      .run();
  }
}

async function closeDigest(db: D1Database, day: string, now: Date): Promise<void> {
  const at = now.toISOString();
  await db.batch([
    db
      .prepare("INSERT INTO digests (day, closed_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
      .bind(day, at),
    db
      .prepare(
        `UPDATE alarms SET digest = ?1 WHERE digest IS NULL
         AND raised_at <= (SELECT closed_at FROM digests WHERE day = ?1)`,
      )
      .bind(day),
  ]);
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
  const lines = alarms.map(
    ({ kind, subject, raised_at, cleared_at }) =>
      `${kind}: ${subject}\nRaised ${raised_at}, ${cleared_at === null ? "still open" : `cleared ${cleared_at}`}`,
  );
  return { subject: `AI Frontier Status Alarm: ${count}, ${day}`, text: lines.join("\n\n") };
}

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
  const [day = "", hour = ""] = now
    .toLocaleString("sv-SE", { timeZone: "America/New_York" })
    .split(/[ :]/);
  return { day, hour: Number(hour) };
}
