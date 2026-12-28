import type { Workers } from "../../src/collector/log-scan.ts";

export const WORKERS: Workers = {
  site: "ai-frontier-status",
  admin: "ai-frontier-status-admin",
  collector: "ai-frontier-status-collector",
  contact: "ai-frontier-status-contact",
};

/** What the logs hold of a message, in the form in which the binding answers. */
export const entry = (changes: object = {}) => ({
  count: 3,
  firstAt: "2026-12-26 18:04:46.792",
  lastAt: "2026-12-27 10:35:09.587",
  level: "warn",
  words: "There is no page data yet.",
  worker: WORKERS.site,
  ...changes,
});

/** Stands in for the logs. It answers every query with the same rows, and keeps each query on one line. */
export function logsWith(...rows: Record<string, unknown>[]) {
  const asked: AnalyticsSQLQuery[] = [];
  const query = (request: AnalyticsSQLQuery) => {
    asked.push({ ...request, query: request.query.replace(/\s+/g, " ").trim() });
    const statistics = { elapsed_ms: 72, rows_read: 1_459_005, bytes_read: 48_021_550 };
    return Promise.resolve({ data: rows, rows: rows.length, statistics });
  };
  return { asked, logs: { query } as AnalyticsSQLBinding };
}
