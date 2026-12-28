import type { Workers } from "./log-scan.ts";

export async function countRequests(
  _: D1Database,
  usage: AnalyticsSQLBinding,
  { site, admin, contact }: Workers,
  now: Date,
): Promise<void> {
  const params = { to: now.toISOString(), site, admin, contact };
  await usage.query({ query: "", params });
}

export const feeShare = (_: D1Database, now: Date): Promise<number | null> =>
  Promise.resolve(Number.isNaN(now.getTime()) ? 0 : null);
