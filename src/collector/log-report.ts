import { inert } from "../domain/inert.ts";
import { COPY } from "../pages/copy.ts";
import { inNewYork } from "./digest.ts";
import { send, type Email, type Mail } from "./mail.ts";
import { slot } from "./sends.ts";

const { logs: WORDS } = COPY.console;
/** The email has this many entries in full and counts the rest. */
const IN_FULL = 50;

interface Row {
  worker: string;
  level: string;
  message: string;
  firstAt: string;
  lastAt: string;
  count: number;
  /** How many entries are new, and the id of the latest. */
  found: number;
  latest: number;
}

/** Writes the day's email with what the log scan has found for the first time. A day (UTC) has one. */
export async function writeLogReport(db: D1Database, scheduledAt: Date): Promise<void> {
  const { results } = await db
    .prepare(
      `SELECT worker, level, message, first_at AS firstAt, last_at AS lastAt, count,
         count(*) OVER () AS found, max(id) OVER () AS latest
       FROM findings WHERE report IS NULL ORDER BY level, last_at DESC, id LIMIT ?`,
    )
    .bind(IN_FULL)
    .all<Row>();
  const [first] = results;
  if (first === undefined) return;
  const day = scheduledAt.toISOString().slice(0, 10);
  const { subject, text } = reportEmail(day, first.found, results);
  await db.batch([
    slot(db, "log scan", scheduledAt),
    db
      .prepare("INSERT INTO log_reports (day, subject, text) SELECT ?, ?, ? WHERE changes() = 1")
      .bind(day, subject, text),
    db
      .prepare("UPDATE findings SET report = ? WHERE report IS NULL AND id <= ? AND changes() = 1")
      .bind(day, first.latest),
  ]);
}

/** Sends the emails that the mail service hasn't taken yet, the oldest first. */
export async function sendLogReports(db: D1Database, mail: Mail): Promise<void> {
  const { results } = await db
    .prepare("SELECT day, subject, text FROM log_reports ORDER BY day")
    .all<Email & { day: string }>();
  for (const { day, ...email } of results) {
    await send(mail, `log-scan-${day}`, email);
    await db.prepare("DELETE FROM log_reports WHERE day = ?").bind(day).run();
  }
}

function reportEmail(day: string, found: number, inFull: readonly Row[]): Email {
  const more = found > inFull.length ? [WORDS.more(found - inFull.length)] : [];
  return {
    subject: `AI Frontier Status Log Scan: ${WORDS.subject(found, day)}`,
    text: [...inFull.map(textOf), ...more].join("\n\n"),
  };
}

function textOf({ worker, level, message, firstAt, lastAt, count }: Row): string {
  const times = [...new Set([firstAt, lastAt].map(inNewYork))].join(" to ");
  return `${inert(message)}\n${inert(WORDS.entry(level, worker, count))}\n${times}`;
}
