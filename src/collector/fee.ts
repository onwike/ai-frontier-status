import { readRequests } from "../domain/logs.ts";
import { MONTHLY_FEE } from "../domain/prices.ts";
import { DOLLAR } from "../domain/spending.ts";
import type { Workers } from "./log-scan.ts";

const DAY_MS = 86_400_000;

/**
 * The requests to the site and the console, by address, which also finds those to a new Worker. The
 * files in the site's assets folder reach no Worker.
 */
const BOARD = `
  SELECT COUNT(*) AS board FROM events.httpRequests
  WHERE timestamp >= $from AND timestamp < $to
    AND (clientRequestHttpHost LIKE $site AND clientRequestPath NOT LIKE '/assets/%'
      OR clientRequestHttpHost LIKE $admin)`;

/** The requests to every Worker but the contact Worker. */
const ACCOUNT = `
  SELECT COUNT(*) AS account FROM events.workersInvocations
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
  const period = {
    from: new Date(now.getTime() - 30 * DAY_MS).toISOString(),
    to: now.toISOString(),
  };
  const [toBoard, toAccount] = await Promise.all([
    usage.query({ query: BOARD, params: { ...period, site: `${site}.%`, admin: `${admin}.%` } }),
    usage.query({ query: ACCOUNT, params: { ...period, contact } }),
  ]);
  const board = readRequests(toBoard.data, "board");
  const account = readRequests(toAccount.data, "account");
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
  // Both counts are estimates, so the board's can be the larger one in an account with little else.
  const share = Math.min(count.board / count.account, 1);
  return Math.round(share * MONTHLY_FEE.dollars * DOLLAR);
}
