import { inNewYork } from "../collector/digest.ts";
import { send, type Email, type Mail } from "../collector/mail.ts";
import { takeSlot } from "../collector/sends.ts";
import { COPY } from "../pages/copy.ts";
import { letterOf, type Message } from "../pages/submissions.ts";
import type { Env } from "./env.ts";
import { openAll } from "./submissions.ts";

const { held: WORDS } = COPY.console;
/** The email has this many messages in full and counts the rest. */
const IN_FULL = 50;

interface Row {
  receivedAt: string;
  envelope: string;
  /** How many messages wait, and when the newest one came. */
  count: number;
  newest: string;
}

/**
 * Sends the messages that have waited since an earlier day as one email. After a send that fails, the
 * next run tries again with the same messages.
 */
export async function sendHeld(env: Env, fetch: Mail["fetch"], now: Date): Promise<void> {
  const { DB, SUBMISSIONS, RESEND_API_KEY: apiKey, CONTACT_TO: recipient } = env;
  const day = now.toISOString().slice(0, 10);
  const { results } = await SUBMISSIONS.prepare(
    `SELECT received_at AS receivedAt, envelope,
       count(*) OVER () AS count, max(received_at) OVER () AS newest
     FROM submissions WHERE held = 1 AND received_at < ? ORDER BY received_at, id LIMIT ?`,
  )
    .bind(day, IN_FULL)
    .all<Row>();
  const [oldest] = results;
  if (oldest === undefined || !(await hasSlot(DB, day, now))) return;
  const email = heldEmail(oldest, await openAll(results, env.SUBMISSIONS_PRIVATE_KEY));
  const id = await send({ fetch, apiKey, recipient }, `held-contact-${day}`, email);
  await SUBMISSIONS.batch([
    SUBMISSIONS.prepare(
      `UPDATE requests SET stage = 'Emailed', email_id = ?, updated_at = ?
       WHERE id IN (SELECT id FROM submissions WHERE held = 1 AND received_at < ?)`,
    ).bind(id, now.toISOString(), day),
    SUBMISSIONS.prepare("UPDATE submissions SET held = 0 WHERE held = 1 AND received_at < ?").bind(
      day,
    ),
  ]);
}

/** Takes the day's slot, unless an earlier run already has it. */
async function hasSlot(db: D1Database, day: string, now: Date): Promise<boolean> {
  await takeSlot(db, "held contact", now);
  const slot = await db
    .prepare("SELECT 1 FROM sends WHERE day = ? AND class = 'held contact'")
    .bind(day)
    .first();
  return slot !== null;
}

type Opened = Pick<Row, "receivedAt"> & { message: Message | null };

function heldEmail({ count, receivedAt, newest }: Row, inFull: readonly Opened[]): Email {
  const days = [receivedAt, newest].map((time) => inNewYork(time).split(",")[0]);
  const more = count > inFull.length ? [WORDS.more(count - inFull.length)] : [];
  return {
    subject: `Portfolio Contact Request: ${WORDS.subject(count, [...new Set(days)].join(" to "))}`,
    text: [inFull.map(textOf).join("\n\n----------\n\n"), ...more].join("\n\n"),
  };
}

function textOf({ receivedAt, message }: Opened): string {
  const { subject, details, text } = letterOf(message);
  const head = [subject, inNewYork(receivedAt), ...details.map((detail) => detail.join(": "))];
  return `${head.join("\n")}\n\n${text}`.trimEnd();
}
