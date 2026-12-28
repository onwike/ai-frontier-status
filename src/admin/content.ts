import { currentSettings } from "../collector/settings.ts";
import { budgetAt } from "../collector/spending.ts";
import { inDollars } from "../domain/spending.ts";
import type { ConsoleData } from "../pages/console.ts";
import { readDiagnostics } from "./diagnostics.ts";
import type { Env } from "./env.ts";
import { lastChange, readPublicLook } from "./settings.ts";
import { readRequests, readSubmissions } from "./submissions.ts";
import { lastTestAlarm } from "./test-alarm.ts";

/** What the console shows, with the submissions that came before the given one. */
export async function readConsole(
  env: Env,
  before: string | null,
  now: Date,
): Promise<ConsoleData> {
  const db = env.DB;
  const [
    settings,
    lookChange,
    publicLook,
    { spent },
    testAlarm,
    sent,
    contactBudget,
    pingedAt,
    submissions,
    requests,
    diagnostics,
  ] = await Promise.all([
    currentSettings(db),
    lastChange(db, "look"),
    readPublicLook(env),
    budgetAt(db, now),
    lastTestAlarm(db),
    sentOn(db, now),
    db.prepare("SELECT daily FROM email_budgets WHERE class = 'contact'").first<number>("daily"),
    db.prepare("SELECT finished_at FROM jobs WHERE name = 'ping'").first<string>("finished_at"),
    readSubmissions(env, before),
    readRequests(env),
    readDiagnostics(env, now),
  ]);
  return {
    settings,
    lookChange,
    publicLook,
    spent: spent === null ? null : inDollars(spent),
    testAlarm,
    sent,
    contactBudget,
    pingedAt,
    submissions,
    requests,
    diagnostics,
  };
}

/** How many emails of each class went out on a day of the mail service, which is one of UTC. */
async function sentOn(db: D1Database, now: Date): Promise<ConsoleData["sent"]> {
  const { results } = await db
    .prepare("SELECT class, count FROM sends WHERE day = ?")
    .bind(now.toISOString().slice(0, 10))
    .all<{ class: string; count: number }>();
  return Object.fromEntries(results.map((row) => [row.class, row.count]));
}
