import { describe, expect, test } from "vitest";
import { feedsOf, type Gather } from "../../src/collector/gather.ts";
import { finishPoll, saveGathers, startPoll } from "../../src/collector/store.ts";
import { finishJob, type Job } from "../../src/collector/jobs.ts";
import { sourceAlarms, watch } from "../../src/collector/watchdog.ts";
import { FEED_READERS } from "../../src/domain/feeds/readers.ts";
import type { Poll } from "../../src/domain/official.ts";
import { PROCESSOR_BUDGET_MS } from "../../src/domain/reliability.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { savedAnswer } from "./answers.ts";
import { DB, rows } from "./database.ts";

const FEEDS = feedsOf(SEED_CATALOG);
const URLS = FEEDS.map(({ url }) => url);
const [FIRST = ""] = URLS;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 7, minute));

const pollsAt = (readAt: Date): Map<string, Poll> =>
  new Map(
    FEEDS.map(({ url, format }) => {
      const answer = savedAnswer(url);
      if (answer === null) throw new Error(`No saved answer for ${url}.`);
      return [url, { readAt, reading: FEED_READERS[format](answer) }];
    }),
  );
/** Every feed, asked by each poll of the last hour. */
const askedUntil = (last: Date) =>
  new Map(URLS.map((url) => [url, { first: new Date(last.getTime() - 55 * 60_000), last }]));

describe("what counts as an alarm", () => {
  const alarms = (minute: number, polls = pollsAt(at(0)), asked = askedUntil(at(0))) =>
    sourceAlarms(SEED_CATALOG, at(0), asked, polls, at(minute));

  test("a healthy board raises none", () => {
    expect(alarms(2)).toEqual([]);
  });

  test("a source that the last poll has no entry for is missing", () => {
    const asked = askedUntil(at(0));
    asked.set(FIRST, { first: at(-55), last: at(-5) });
    expect(alarms(2, pollsAt(at(0)), asked)).toEqual([{ kind: "missing source", subject: FIRST }]);
  });

  test("a source without a good reading for more than 15 minutes is stale", () => {
    const polls = pollsAt(at(0));
    const reading = polls.get(FIRST)?.reading;
    if (reading === undefined) throw new Error("The first feed has no reading.");
    polls.set(FIRST, { readAt: at(-13), reading });
    expect(alarms(2, polls)).toEqual([]);
    expect(alarms(3, polls)).toContainEqual({ kind: "stale source", subject: FIRST });
  });

  test("a source that never gave a good reading is stale 15 minutes after it was first asked", () => {
    const polls = pollsAt(at(0));
    polls.delete(FIRST);
    const asked = askedUntil(at(0)).set(FIRST, { first: at(-10), last: at(0) });
    expect(alarms(5, polls, asked)).toEqual([]);
    expect(alarms(6, polls, asked)).toContainEqual({ kind: "stale source", subject: FIRST });
  });

  test("a source without an entry in the last hour counts from its last good reading", () => {
    const polls = pollsAt(at(0));
    const reading = polls.get(FIRST)?.reading;
    if (reading === undefined) throw new Error("The first feed has no reading.");
    polls.set(FIRST, { readAt: at(-65), reading });
    const asked = askedUntil(at(0));
    asked.delete(FIRST);
    expect(alarms(2, polls, asked)).toEqual([
      { kind: "missing source", subject: FIRST },
      { kind: "stale source", subject: FIRST },
    ]);
  });

  test("a source that no poll has asked yet raises nothing", () => {
    const polls = pollsAt(at(0));
    polls.delete(FIRST);
    const asked = askedUntil(at(0));
    asked.delete(FIRST);
    expect(alarms(2, polls, asked)).toEqual([]);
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
    expect(alarms(2, polls)).toEqual([
      { kind: "missing component", subject: `${component.name} (${component.id}) on workos` },
    ]);
  });
});

describe("the alarm record", () => {
  /**
   * Finishes a poll in which every feed answered, except the silent ones, and the other jobs with it.
   * It leaves no entry for a feed that it skipped.
   */
  const finish = async (
    minute: number,
    silent: readonly string[] = [],
    late: Job[] = [],
    skipped = "",
  ) => {
    await startPoll(DB, at(minute), at(minute));
    const gathers = [...pollsAt(at(minute))].map(([url, { reading }]): Gather =>
      silent.includes(url)
        ? { url, at: at(minute), outcome: "timeout", detail: "10000 ms" }
        : { url, at: at(minute), outcome: "read", reading },
    );
    const entries = gathers.filter(({ url }) => url !== skipped);
    await saveGathers(DB, at(minute), entries);
    await finishPoll(DB, at(minute), new Map(), at(minute));
    for (const job of ["poll", "probes", "summaries"] as const) {
      if (!late.includes(job)) await finishJob(DB, job, at(minute));
    }
  };
  const alarms = () =>
    rows("SELECT kind, subject, raised_at, cleared_at FROM alarms ORDER BY raised_at, subject");
  const alarm = (kind: string, subject: string, raised: number, cleared: number | null = null) => ({
    kind,
    subject,
    raised_at: at(raised).toISOString(),
    cleared_at: cleared === null ? null : at(cleared).toISOString(),
  });

  test("the first look, before any poll, raises nothing", async () => {
    expect(await watch(DB, SEED_CATALOG, at(2))).toBe(true);
    expect(await alarms()).toEqual([]);
  });

  test("a job that stays overdue raises one alarm, which clears once the job is back", async () => {
    await finish(0);
    expect(await watch(DB, SEED_CATALOG, at(2))).toBe(true);
    for (const minute of [5, 10, 15, 20]) {
      await finish(minute, [], ["probes"]);
      expect(await watch(DB, SEED_CATALOG, at(minute + 2))).toBe(minute < 15);
    }
    await finish(25);
    expect(await watch(DB, SEED_CATALOG, at(27))).toBe(true);
    expect(await alarms()).toEqual([alarm("overdue job", "probes", 17, 27)]);
  });

  test.each(["log-scan", "processor-time"])(
    "an overdue run of %s raises its alarm and holds no ping back",
    async (job) => {
      await finish(0);
      await DB.prepare("INSERT INTO jobs VALUES (?1, ?2, ?2)")
        .bind(job, at(-26 * 60).toISOString())
        .run();
      expect(await watch(DB, SEED_CATALOG, at(2))).toBe(true);
      expect(await alarms()).toEqual([alarm("overdue job", job, 2)]);
      await finish(20, [], ["probes"]);
      expect(await watch(DB, SEED_CATALOG, at(22))).toBe(false);
    },
  );

  test("a single failed read raises nothing, not even the first one of a new source", async () => {
    await finish(0);
    // As if the source had joined the catalog after that poll.
    const forget = ["gathers", "readings"].map((table) =>
      DB.prepare(`DELETE FROM ${table} WHERE url = ?`).bind(FIRST),
    );
    await DB.batch(forget);
    await watch(DB, SEED_CATALOG, at(2));
    await finish(5, [FIRST]);
    await watch(DB, SEED_CATALOG, at(7));
    expect(await alarms()).toEqual([]);
  });

  test("a source that the polls skip keeps its alarms until it's back", async () => {
    await finish(0);
    for (let minute = 5; minute <= 70; minute += 5) {
      await finish(minute, [], [], FIRST);
      await watch(DB, SEED_CATALOG, at(minute + 2));
    }
    expect(await alarms()).toEqual([
      alarm("missing source", FIRST, 7),
      alarm("stale source", FIRST, 17),
    ]);
    await finish(75);
    await watch(DB, SEED_CATALOG, at(77));
    expect(await alarms()).toEqual([
      alarm("missing source", FIRST, 7, 77),
      alarm("stale source", FIRST, 17, 77),
    ]);
  });

  test("a job above its budget raises an alarm that waits for no poll and holds no ping back", async () => {
    const measure = (ms: number) =>
      DB.prepare("INSERT OR REPLACE INTO processor_time VALUES ('poll', 57, ?, ?)")
        .bind(ms, at(0).toISOString())
        .run();
    await measure(PROCESSOR_BUDGET_MS);
    await watch(DB, SEED_CATALOG, at(2));
    expect(await alarms()).toEqual([]);
    for (const minute of [7, 12]) {
      await measure(PROCESSOR_BUDGET_MS + minute);
      expect(await watch(DB, SEED_CATALOG, at(minute))).toBe(true);
    }
    expect(await alarms()).toEqual([alarm("slow job", "poll", 7)]);
    await measure(PROCESSOR_BUDGET_MS);
    await watch(DB, SEED_CATALOG, at(17));
    expect(await alarms()).toEqual([alarm("slow job", "poll", 7, 17)]);
  });

  test("a stale source keeps its alarm while the poll is overdue", async () => {
    await finish(0);
    for (const minute of [5, 10, 15, 20]) await finish(minute, [FIRST]);
    await watch(DB, SEED_CATALOG, at(22));
    await watch(DB, SEED_CATALOG, at(40));
    expect(await alarms()).toEqual([
      alarm("stale source", FIRST, 22),
      alarm("overdue job", "poll", 40),
      alarm("overdue job", "probes", 40),
      alarm("overdue job", "summaries", 40),
    ]);
  });
});
