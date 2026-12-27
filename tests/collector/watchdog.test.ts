import { describe, expect, test } from "vitest";
import { feedsOf, type Gather } from "../../src/collector/gather.ts";
import { finishPoll, saveGathers, startPoll } from "../../src/collector/store.ts";
import { findAlarms, watch } from "../../src/collector/watchdog.ts";
import { FEED_READERS } from "../../src/domain/feeds/readers.ts";
import type { Poll } from "../../src/domain/official.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { DB, rows } from "./database.ts";

const saved = import.meta.glob<string>("../fixtures/feeds/**/*.{json,xml}", {
  query: "?raw",
  import: "default",
  eager: true,
});
const capture = (path: string): string => {
  const body = saved[`../fixtures/feeds/${path}`];
  if (body === undefined) throw new Error(`No response is saved at ${path}.`);
  return body;
};

/** A saved answer for each feed, by a part of its address. */
const ANSWERS: readonly (readonly [part: string, path: string])[] = [
  ["status.openai.com/api/v2", "statuspage/openai-components.json"],
  ["status.openai.com/api/v1", "incident-io/openai-all-clear.json"],
  ["status.claude.com", "statuspage/claude-open-incident.json"],
  ["status.cloud.google.com", "google-cloud/open-incident.json"],
  ["status.x.ai", "spacexsi/all-clear.xml"],
  ["status.deepseek.com", "flashduty/deepseek-all-clear.json"],
  ["status.cohere.com", "statuspage/cohere-components.json"],
  ["status.perplexity.com/api/v2", "statuspage/perplexity-components.json"],
  ["status.perplexity.com/api/v1", "incident-io/perplexity-all-clear.json"],
  ["api.meta.ai", "meta/all-clear.json"],
  ["azure.status.microsoft", "azure/all-clear.xml"],
  ["status.aws.amazon.com", "aws/oregon-all-clear.xml"],
  ["ocistatus.oraclecloud.com", "oracle/all-clear.json"],
  ["cloudflarestatus.com", "statuspage/cloudflare-minor-headline.json"],
  ["status.workos.com", "statuspage/workos-all-clear.json"],
];
const FEEDS = feedsOf(SEED_CATALOG);
const URLS = FEEDS.map(({ url }) => url);
const [FIRST = ""] = URLS;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 7, minute));

const pollsAt = (readAt: Date): Map<string, Poll> =>
  new Map(
    FEEDS.map(({ url, format }) => {
      const answer = ANSWERS.find(([part]) => url.includes(part));
      if (answer === undefined) throw new Error(`No saved answer for ${url}.`);
      return [url, { readAt, reading: FEED_READERS[format](capture(answer[1])) }];
    }),
  );
const lastPoll = (minute: number, urls = URLS) => ({
  scheduledAt: at(minute),
  gathered: new Set(urls),
});

describe("what counts as an alarm", () => {
  test("a healthy board raises none", () => {
    expect(findAlarms(SEED_CATALOG, lastPoll(0), pollsAt(at(0)), at(2))).toEqual([]);
  });

  test("a source that the last poll has no entry for is missing", () => {
    const alarms = findAlarms(SEED_CATALOG, lastPoll(0, URLS.slice(1)), pollsAt(at(0)), at(2));
    expect(alarms).toEqual([{ kind: "missing source", subject: FIRST }]);
  });

  test("a source without a good reading for more than 15 minutes is stale", () => {
    const polls = pollsAt(at(20));
    const reading = polls.get(FIRST)?.reading;
    if (reading === undefined) throw new Error("The first feed has no reading.");
    polls.set(FIRST, { readAt: at(5), reading });
    expect(findAlarms(SEED_CATALOG, lastPoll(20), polls, at(20))).toEqual([]);
    expect(findAlarms(SEED_CATALOG, lastPoll(20), polls, at(21))).toContainEqual({
      kind: "stale source",
      subject: FIRST,
    });
  });

  test("a component that leaves its page is missing", () => {
    const polls = pollsAt(at(0));
    const url = "https://status.workos.com/api/v2/summary.json";
    const workos = polls.get(url);
    const part = SEED_CATALOG.platforms
      .flatMap(({ parts }) => parts)
      .find(({ page }) => page === "workos");
    const [component] = part?.components ?? [];
    if (workos === undefined || component === undefined)
      throw new Error("WorkOS isn't in the catalog.");
    const states = new Map([...workos.reading.states].filter(([id]) => id !== component.id));
    polls.set(url, { ...workos, reading: { ...workos.reading, states } });
    expect(findAlarms(SEED_CATALOG, lastPoll(0), polls, at(2))).toEqual([
      { kind: "missing component", subject: `${component.name} (${component.id}) on workos` },
    ]);
  });

  test.each([null, lastPoll(0)])("a frozen poll is the only alarm: %j", (last) => {
    expect(findAlarms(SEED_CATALOG, last, new Map(), at(16))).toEqual([
      { kind: "frozen poll", subject: "collector" },
    ]);
  });
});

describe("the alarm record", () => {
  /** Finishes a poll in which every feed answered, except the ones given. */
  const finish = async (minute: number, silent: readonly string[] = []) => {
    await startPoll(DB, at(minute), at(minute));
    const gathers = [...pollsAt(at(minute))].map(([url, { reading }]): Gather =>
      silent.includes(url)
        ? { url, at: at(minute), outcome: "timeout", detail: "10000 ms" }
        : { url, at: at(minute), outcome: "read", reading },
    );
    await saveGathers(DB, at(minute), gathers);
    await finishPoll(DB, at(minute), new Map(), at(minute));
  };
  const alarms = () => rows("SELECT kind, raised_at, cleared_at FROM alarms ORDER BY raised_at");

  test("a poll that stays frozen raises one alarm, which clears when the poll is back", async () => {
    await finish(0);
    expect(await watch(DB, SEED_CATALOG, at(2))).toBe(true);
    for (const minute of [17, 22, 27])
      expect(await watch(DB, SEED_CATALOG, at(minute))).toBe(false);
    await finish(30);
    expect(await watch(DB, SEED_CATALOG, at(32))).toBe(true);
    expect(await alarms()).toEqual([
      { kind: "frozen poll", raised_at: at(17).toISOString(), cleared_at: at(32).toISOString() },
    ]);
  });

  test("a single failed read raises nothing", async () => {
    await finish(0);
    await finish(5, [FIRST]);
    await watch(DB, SEED_CATALOG, at(7));
    expect(await alarms()).toEqual([]);
  });

  test("a stale source keeps its alarm while the poll is frozen", async () => {
    await finish(0);
    for (const minute of [5, 10, 15, 20]) await finish(minute, [FIRST]);
    await watch(DB, SEED_CATALOG, at(22));
    await watch(DB, SEED_CATALOG, at(40));
    expect(await alarms()).toEqual([
      { kind: "stale source", raised_at: at(22).toISOString(), cleared_at: null },
      { kind: "frozen poll", raised_at: at(40).toISOString(), cleared_at: null },
    ]);
  });
});
