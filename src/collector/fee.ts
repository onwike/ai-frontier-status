import { readRequests } from "../domain/logs.ts";
import { MONTHLY_FEE } from "../domain/prices.ts";
import { DOLLAR } from "../domain/spending.ts";
import type { Workers } from "./log-scan.ts";

const DAY_MS = 86_400_000;

/** The requests to the site and the console, beside those to every Worker but the contact Worker. */
const REQUESTS = `
  SELECT countIf(scriptName IN ($site, $admin)) AS board, COUNT(*) AS account
  FROM events.workersInvocations
  WHERE timestamp >= $from AND timestamp < $to
    AND invocationType = 'fetch' AND scriptName <> $contact`;

interface Count {
  board: number;
  account: number;
  at: string;
}

const lastCount = (db: D1Database): Promise<Count | null> =>
  db.prepare("SELECT board, account, counted_at AS at FROM account_requests").first<Count>();

/** Counts the requests of the last 30 days, once a day. */
export async function countRequests(
  db: D1Database,
  usage: AnalyticsSQLBinding,
  { site, admin, contact }: Workers,
  now: Date,
): Promise<void> {
  const last = await lastCount(db);
  if (last !== null && now.getTime() - Date.parse(last.at) < DAY_MS) return;
  const from = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const params = { from, to: now.toISOString(), site, admin, contact };
  const { data } = await usage.query({ query: REQUESTS, params });
  const { board, account } = readRequests(data);
  if (board === 0) throw new Error("The count has no request to the board.");
  await db.batch([
    db.prepare("DELETE FROM account_requests"),
    db
      .prepare("INSERT INTO account_requests (board, account, counted_at) VALUES (?, ?, ?)")
      .bind(board, account, now.toISOString()),
  ]);
}

/** The board's share of Cloudflare's monthly fee, or null without a count from the last two days. */
export async function feeShare(db: D1Database, now: Date): Promise<number | null> {
  const count = await lastCount(db);
  if (count === null || now.getTime() - Date.parse(count.at) > 2 * DAY_MS) return null;
  return Math.round((count.board / count.account) * MONTHLY_FEE.dollars * DOLLAR);
}
