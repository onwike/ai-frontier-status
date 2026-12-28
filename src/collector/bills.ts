import {
  readAnthropicCosts,
  readCloudflareUsage,
  readOpenAiCosts,
  readSpaceXsiUsage,
  type Bill,
} from "../domain/bills.ts";
import { isCurrent } from "../domain/spending.ts";
import { ask, AT_ONCE, bearer, inTurn, type GatherOptions, type KeyedRequest } from "./gather.ts";

type Secret =
  | "OPENAI_ADMIN_KEY"
  | "OPENAI_PROJECT_ID"
  | "ANTHROPIC_ADMIN_KEY"
  | "ANTHROPIC_WORKSPACE_ID"
  | "XAI_MANAGEMENT_KEY"
  | "XAI_TEAM_ID"
  | "CLOUDFLARE_BILLING_TOKEN"
  | "CLOUDFLARE_ACCOUNT_ID";

/** The keys that open the bills, each with the id of what the board's own calls run under. */
export type BillSecrets = Partial<Record<Secret, string>>;

interface Source {
  secrets: readonly [key: Secret, id: Secret];
  /** Asks for every day from the first time up to the second one. */
  request: (key: string, id: string, from: Date, to: Date) => [url: string, KeyedRequest];
  read: (body: string) => Bill;
  /** Whether others run under the same id. A day then costs the board what it counted itself, at most. */
  shared?: boolean;
}

const DAY_MS = 86_400_000;
/** Each reading covers as many days as the longest month has. */
const DAYS = 31;

const withQuery = (address: string, values: Record<string, string>) =>
  `${address}?${new URLSearchParams(values).toString()}`;
const dayOf = (time: Date) => time.toISOString().slice(0, 10);

const SOURCES: Readonly<Record<string, Source>> = {
  openai: {
    secrets: ["OPENAI_ADMIN_KEY", "OPENAI_PROJECT_ID"],
    request: (key, id, from, to) => [
      withQuery("https://api.openai.com/v1/organization/costs", {
        start_time: String(from.getTime() / 1_000),
        end_time: String(to.getTime() / 1_000),
        limit: String(DAYS),
        project_ids: id,
      }),
      { headers: bearer(key) },
    ],
    read: readOpenAiCosts,
  },
  anthropic: {
    secrets: ["ANTHROPIC_ADMIN_KEY", "ANTHROPIC_WORKSPACE_ID"],
    request: (key, id, from, to) => [
      withQuery("https://api.anthropic.com/v1/organizations/analytics/cost", {
        starting_at: from.toISOString(),
        ending_at: to.toISOString(),
        time_bucket_width: "1d",
        limit: String(DAYS),
        "workspace_ids[]": id,
      }),
      {
        headers: {
          "x-api-key": key,
          "anthropic-version": "2026-10-21",
          "anthropic-beta": "analytics-usage-cost-2026-08-24",
        },
      },
    ],
    read: readAnthropicCosts,
  },
  spacexsi: {
    secrets: ["XAI_MANAGEMENT_KEY", "XAI_TEAM_ID"],
    request: (key, id, from, to) => [
      `https://management-api.x.ai/v1/billing/teams/${encodeURIComponent(id)}/usage`,
      {
        method: "POST",
        headers: { ...bearer(key), "content-type": "application/json" },
        body: JSON.stringify({
          analyticsRequest: {
            timeRange: {
              startTime: `${dayOf(from)} 00:00:00`,
              endTime: `${dayOf(to)} 00:00:00`,
              timezone: "Etc/GMT",
            },
            timeUnit: "TIME_UNIT_DAY",
            values: [{ name: "usd", aggregation: "AGGREGATION_SUM" }],
            groupBy: [],
            filters: [],
          },
        }),
      },
    ],
    read: readSpaceXsiUsage,
  },
  "workers-ai": {
    secrets: ["CLOUDFLARE_BILLING_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
    request: (key, id, from, to) => [
      withQuery(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(id)}/billable-usage`,
        { from: dayOf(from), to: dayOf(new Date(to.getTime() - DAY_MS)) },
      ),
      { headers: bearer(key) },
    ],
    read: readCloudflareUsage,
    shared: true,
  },
};

/**
 * Reads every bill that both of its secrets are set for, and drops the others with their days. A failure
 * is noted, and the last good reading stays.
 */
export async function readBills(
  db: D1Database,
  secrets: BillSecrets,
  options: GatherOptions,
): Promise<void> {
  const open = Object.entries(SOURCES).flatMap(([name, source]) => {
    const [key, id] = source.secrets.map((secret) => secrets[secret]);
    return key && id ? [{ name, key, id, ...source }] : [];
  });
  await db.batch([
    db
      .prepare("DELETE FROM bills WHERE source NOT IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(open.map(({ name }) => name))),
    db.prepare("DELETE FROM bill_days WHERE source NOT IN (SELECT source FROM bills)"),
  ]);
  const tomorrow = new Date((Math.floor(options.now().getTime() / DAY_MS) + 1) * DAY_MS);
  const from = new Date(tomorrow.getTime() - DAYS * DAY_MS);
  await inTurn(open, AT_ONCE, async ({ name, key, id, request, read }) => {
    const [url, keyed] = request(key, id, from, tomorrow);
    const answer = await ask(url, read, options, keyed);
    await (answer.outcome === "read"
      ? saveBill(db, name, from, answer.reading, answer.at)
      : noteProblem(db, name, `${answer.outcome}: ${answer.detail}`, answer.at));
  });
}

/** Puts the days that a bill names since the given one in the place of those it named before. */
async function saveBill(
  db: D1Database,
  source: string,
  from: Date,
  { days, asOf }: Bill,
  at: Date,
): Promise<void> {
  const readAt = at.toISOString();
  const clear = db
    .prepare("DELETE FROM bill_days WHERE source = ? AND day >= ?")
    .bind(source, dayOf(from));
  const fill = db
    .prepare(
      `INSERT OR REPLACE INTO bill_days (source, day, nanos, counted)
       SELECT ?1, value ->> 0, value ->> 1, coalesce(costs.nanos, 0)
       FROM json_each(?2) LEFT JOIN costs ON costs.source = ?1 AND costs.day = value ->> 0`,
    )
    .bind(source, JSON.stringify([...days]));
  const cap = db
    .prepare("UPDATE bill_days SET nanos = min(nanos, counted) WHERE source = ?")
    .bind(source);
  const note = db
    .prepare(
      `INSERT INTO bills (source, watched_from, as_of) VALUES (?1, ?2, ?3)
       ON CONFLICT (source) DO UPDATE SET as_of = excluded.as_of, problem = NULL`,
    )
    .bind(source, readAt, asOf !== undefined && asOf < readAt ? asOf : readAt);
  await db.batch([clear, fill, ...(SOURCES[source]?.shared === true ? [cap] : []), note]);
}

async function noteProblem(
  db: D1Database,
  source: string,
  problem: string,
  at: Date,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO bills (source, watched_from, problem) VALUES (?, ?, ?)
       ON CONFLICT (source) DO UPDATE SET problem = excluded.problem`,
    )
    .bind(source, at.toISOString(), problem)
    .run();
}

/** The sources whose bill isn't current, or hasn't been read since the first try a day ago. */
export async function staleBills(db: D1Database, now: Date): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT source, coalesce(as_of, watched_from) AS since FROM bills")
    .all<{ source: string; since: string }>();
  return results.filter(({ since }) => !isCurrent(since, now)).map(({ source }) => source);
}
