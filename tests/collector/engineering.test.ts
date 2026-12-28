import { describe, expect, test, vi } from "vitest";
import { accuracyOf } from "../../src/collector/accuracy.ts";
import { publishEngineering } from "../../src/collector/engineering.ts";
import { feedsOf, type Gather } from "../../src/collector/gather.ts";
import { finishJob, JOBS } from "../../src/collector/jobs.ts";
import { historiesOf } from "../../src/collector/notices.ts";
import { expireRows } from "../../src/collector/retention.ts";
import { noteFreshness, saveGathers, startPoll } from "../../src/collector/store.ts";
import type { Notice } from "../../src/domain/feeds/notices.ts";
import { percentOf } from "../../src/domain/reliability.ts";
import type { State } from "../../src/domain/state.ts";
import { alarmsOf } from "../../src/pages/alarms.ts";
import { COPY } from "../../src/pages/copy.ts";
import type { EngineeringData } from "../../src/pages/engineering-data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { DB, PAGES, rows } from "./database.ts";

const MINUTE = 60_000;
const DAY = 24 * 60;
/** Minutes after midnight on December 27. */
const at = (minute: number, seconds = 0) => new Date(Date.UTC(2026, 11, 27, 0, minute, seconds));
const iso = (minute: number, seconds = 0) => at(minute, seconds).toISOString();

/**
 * Polls that were due at the given minutes, each with its seconds until the start and the finish, and
 * with the fresh minutes that it noted.
 */
const saved = (
  polls: readonly [minute: number, start: number, finish: number | null, fresh?: number | null][],
) =>
  DB.batch(
    polls.map(([minute, start, finish, fresh = 5]) =>
      DB.prepare(
        "INSERT INTO polls (scheduled_at, started_at, finished_at, fresh_ms) VALUES (?, ?, ?, ?)",
      ).bind(
        iso(minute),
        iso(minute, start),
        finish === null ? null : iso(minute, finish),
        fresh === null ? null : fresh * MINUTE,
      ),
    ),
  );
async function published(now: Date): Promise<EngineeringData> {
  await publishEngineering(DB, PAGES, SEED_CATALOG, now);
  const data = await PAGES.get<EngineeringData>("engineering", "json");
  if (data === null) throw new Error("The entry is missing.");
  return data;
}
const reliability = async (now: Date) => (await published(now)).reliability;

describe("the reliability figures", () => {
  test("before the first poll there's nothing to count", async () => {
    expect(await reliability(at(2))).toEqual({
      window: { days: 30, from: iso(0), to: iso(0) },
      computedAt: iso(2),
      targetPercent: 99.5,
      polls: {
        everyMinutes: 5,
        expected: 0,
        run: 0,
        onTime: 0,
        late: 0,
        missed: 0,
        onTimePercent: null,
        typicalSeconds: null,
      },
      errorBudget: { allowed: 0, used: 0, spent: false, allowedInFullWindow: 43 },
      hours: [],
      freshness: { underMinutes: 15, minutes: 0, freshMinutes: 0, percent: null },
      readings: { expected: 0, read: 0, percent: null },
      sources: [],
      alarms: [],
    });
  });

  test("late and missed polls count against the schedule since the first poll", async () => {
    await saved([
      [0, 2, 4],
      [5, 1, 2],
      [10, 75, 78],
      // The poll at minute 15 left no record, and the one at minute 20 never finished.
      [20, 1, null],
      [25, 0, 2],
      [60, 0, 2],
    ]);
    const { window, polls, errorBudget, hours } = await reliability(at(31));
    expect(window).toEqual({ days: 30, from: iso(0), to: iso(30) });
    expect(polls).toEqual({
      everyMinutes: 5,
      expected: 6,
      run: 4,
      onTime: 3,
      late: 1,
      missed: 2,
      onTimePercent: 50,
      typicalSeconds: 2,
    });
    expect(errorBudget).toEqual({ allowed: 0, used: 3, spent: false, allowedInFullWindow: 43 });
    expect(hours).toEqual([{ from: iso(0), late: 1, missed: 2 }]);
  });

  test("a gap at the start of the 30 days counts as missed after the clean-up too", async () => {
    await saved([
      [-31 * DAY, 0, 2],
      [-29 * DAY, 0, 2],
    ]);
    await expireRows(DB, at(33));
    const { window, polls } = await reliability(at(60));
    expect(window.from).toBe(iso(-30 * DAY + 60));
    expect(polls).toMatchObject({ expected: 30 * 288, run: 1, missed: 30 * 288 - 1 });
  });

  test("they change once an hour, and the accuracy with them", async () => {
    await saved([[0, 0, 2]]);
    expect((await reliability(at(6))).polls.expected).toBe(1);
    const { reliability: same, accuracy } = await published(at(56));
    expect([same.computedAt, accuracy.computedAt]).toEqual([iso(6), iso(6)]);
    const next = await published(at(61));
    expect(next.reliability.polls.expected).toBe(12);
    expect(next.accuracy.computedAt).toBe(iso(61));
  });

  test.each([
    "{",
    "{}",
    "[]",
    '{"reliability":null}',
    `{"reliability":{"computedAt":"${iso(0)}"}}`,
  ])("an entry such as %s gives way to new figures", async (entry) => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    await PAGES.put("engineering", entry);
    const { reliability: found, accuracy } = await published(at(1));
    expect([found.computedAt, accuracy.computedAt]).toEqual([iso(1), iso(1)]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

test.each([
  ["reliability", "sources"],
  ["accuracy", "unknown"],
] as const)("an entry whose %s lacks its %s gives way to new figures", async (name, part) => {
  await saved([[0, 2, 4]]);
  const entry = await published(at(6));
  const older = { ...entry, [name]: { ...entry[name], [part]: undefined } };
  await PAGES.put("engineering", JSON.stringify(older));
  const { [name]: figures } = await published(at(11));
  expect(figures.computedAt).toBe(iso(11));
  expect(figures).toHaveProperty(part);
});

describe("the alarms", () => {
  type Row = [kind: string, subject: string, raised: number, cleared: number | null];
  const raise = (...alarms: Row[]) =>
    DB.batch(
      alarms.map(([kind, subject, raised, cleared]) =>
        DB.prepare(
          "INSERT INTO alarms (kind, subject, raised_at, cleared_at) VALUES (?, ?, ?, ?)",
        ).bind(kind, subject, iso(raised), cleared === null ? null : iso(cleared)),
      ),
    );
  const alarms = async (now: Date) =>
    (await reliability(now)).alarms.map(({ subject, raisedAt, clearedAt }) => [
      subject,
      raisedAt,
      clearedAt,
    ]);

  test("are those that were open within the 30 days, except for missing components", async () => {
    await raise(
      ["overdue job", "poll", -40 * DAY, -30 * DAY - 1],
      ["overdue job", "poll", -35 * DAY, -30 * DAY + 1],
      ["missing component", "API (1) on openai", -60, null],
      ["stale source", "https://status.example.com/", -60, null],
    );
    expect((await reliability(at(0))).alarms).toEqual([
      {
        kind: "stale source",
        subject: "https://status.example.com/",
        raisedAt: iso(-60),
        clearedAt: null,
      },
      {
        kind: "overdue job",
        subject: "poll",
        raisedAt: iso(-35 * DAY),
        clearedAt: iso(-30 * DAY + 1),
      },
    ]);
  });

  test("are all there, the open ones first and then the newest", async () => {
    const over = Array.from({ length: 60 }, (_, index): Row => [
      "overdue job",
      "probes",
      index - 100,
      index - 99,
    ]);
    await raise(["overdue job", "poll", -9 * DAY, null], ...over, [
      "overdue job",
      "summaries",
      -2 * DAY,
      null,
    ]);
    const shown = await alarms(at(0));
    expect(shown.slice(0, 3)).toEqual([
      ["summaries", iso(-2 * DAY), null],
      ["poll", iso(-9 * DAY), null],
      ["probes", iso(-41), iso(-40)],
    ]);
    expect(shown.at(-1)).toEqual(["probes", iso(-100), iso(-99)]);
    expect(shown).toHaveLength(62);
  });

  test("have a name on the page, whatever the watchdog finds", () => {
    expect(new Set(Object.keys(COPY.engineering.reliability.jobs))).toEqual(
      new Set([...Object.keys(JOBS), "watchdog"]),
    );
    const feeds = [...feedsOf(SEED_CATALOG), ...historiesOf(SEED_CATALOG)];
    const names = [...SEED_CATALOG.providers, ...SEED_CATALOG.platforms].map(({ name }) => name);
    for (const { url: subject } of feeds) {
      const alarm = { kind: "stale source", subject, raisedAt: iso(0), clearedAt: null };
      const [shown] = alarmsOf([alarm], SEED_CATALOG, { now: at(1), zone: "UTC" });
      expect(names).toContain(shown?.subject);
    }
  });

  test("stand in the entry from the next run on, and so does their end", async () => {
    await published(at(60));
    await raise(["overdue job", "poll", 62, null]);
    expect(await alarms(at(63))).toEqual([["poll", iso(62), null]]);
    await DB.prepare("UPDATE alarms SET cleared_at = ?").bind(iso(67)).run();
    expect(await alarms(at(68))).toEqual([["poll", iso(62), iso(67)]]);
  });
});

describe("the last runs", () => {
  const parts = async (now: Date) => (await published(now)).runs.parts;
  const jobs = (...finished: [name: Parameters<typeof finishJob>[1], minute: number][]) =>
    Promise.all(finished.map(([name, minute]) => finishJob(DB, name, at(minute))));

  test("before the first run no part has one, except the entry itself", async () => {
    const { parts, ...rules } = (await published(at(1))).runs;
    expect(rules).toEqual({
      computedAt: iso(1),
      everyMinutes: 5,
      staleAfterMinutes: 15,
      snapshotDays: 30,
      providers: 8,
      platforms: 6,
    });
    const { cache, ...others } = parts;
    expect(cache).toEqual({ succeededAt: iso(1), limitMinutes: 15 });
    expect(new Set(Object.values(others).map(({ succeededAt }) => succeededAt))).toEqual(
      new Set([null]),
    );
  });

  test("each part takes its last run from the record it leaves", async () => {
    await saved([
      [0, 0, 2],
      [5, 0, 3],
      [10, 0, null],
    ]);
    await jobs(["poll", 6], ["probes", 7], ["answers", 8], ["ping", 9], ["log-scan", 10]);
    const {
      poller,
      database,
      snapshots,
      probes,
      summarizer,
      switch: ping,
      logs,
    } = await parts(at(11));
    expect([poller, database, snapshots, probes, summarizer, ping]).toEqual(
      [iso(5, 3), iso(5, 3), iso(6), iso(7), iso(8), iso(9)].map((succeededAt) => ({
        succeededAt,
        limitMinutes: 15,
      })),
    );
    expect(logs).toEqual({ succeededAt: iso(10), limitMinutes: 25 * 60 });
  });

  test("they change with every call", async () => {
    await jobs(["probes", 1]);
    expect((await parts(at(2))).probes.succeededAt).toBe(iso(1));
    await jobs(["probes", 6]);
    expect((await parts(at(7))).probes.succeededAt).toBe(iso(6));
  });

  test("the sources are as recent as the one that was read the longest ago", async () => {
    const [first, ...others] = feedsOf(SEED_CATALOG).map(({ url }) => url);
    const read = (url: string | undefined, minute: number) =>
      DB.prepare("INSERT INTO readings VALUES (?, ?, '[]', 'Operational')")
        .bind(url ?? "", iso(minute))
        .run();
    await Promise.all(others.map((url) => read(url, 10)));
    await read("https://retired.example.com/", 0);
    expect((await parts(at(11))).sources.succeededAt).toBeNull();
    await read(first, 5);
    expect((await parts(at(11))).sources.succeededAt).toBe(iso(5));
  });

  test("a digest is done once it's sent, or at once without an alarm", async () => {
    const digest = (day: number, slots: 0 | 1, sentAt: string | null) =>
      DB.prepare("INSERT OR REPLACE INTO digests VALUES (?, ?, ?, ?)")
        .bind(iso(day * DAY).slice(0, 10), iso(day * DAY), slots, sentAt)
        .run();
    const alarmIn = (day: number) =>
      DB.prepare("INSERT OR REPLACE INTO alarms VALUES ('stale source', 'a', '', NULL, ?)")
        .bind(iso(day * DAY).slice(0, 10))
        .run();
    const email = async () => (await parts(at(0))).email;
    await digest(-3, 0, null);
    expect(await email()).toEqual({ succeededAt: iso(-3 * DAY), limitMinutes: 26 * 60 });
    await digest(-2, 0, null);
    await alarmIn(-2);
    expect((await email())?.succeededAt).toBe(iso(-3 * DAY));
    // The send failed, and the alarm went on to the next digest.
    await digest(-1, 0, null);
    await alarmIn(-1);
    await digest(-2, 1, null);
    expect((await email())?.succeededAt).toBe(iso(-3 * DAY));
    await digest(-1, 1, iso(-DAY, 1));
    expect((await email())?.succeededAt).toBe(iso(-DAY));
  });

  test("a part that's switched off isn't among them", async () => {
    const SWITCHED = ["summarizer", "email"];
    const among = async () => Object.keys(await parts(at(0))).filter((id) => SWITCHED.includes(id));
    expect(await among()).toEqual(SWITCHED);
    const set = DB.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?, '')");
    await DB.batch([set.bind("summaries", "false"), set.bind("alarm-emails", "true")]);
    expect(await among()).toEqual(["email"]);
    await set.bind("alarm-emails", "false").run();
    expect(await among()).toEqual([]);
  });
});

describe("the processor time of the jobs", () => {
  const measured = (minute: number) =>
    DB.prepare(
      "INSERT INTO processor_time VALUES ('spending', 24, 41, ?1), ('poll', 288, 325, ?1), ('watchdog', 288, 41, ?1)",
    )
      .bind(iso(minute))
      .run();

  test("has its window and its budget, and the slowest job comes first", async () => {
    await measured(19);
    expect((await published(at(80))).processor).toEqual({
      window: { hours: 24, from: iso(-DAY), to: iso(0) },
      computedAt: iso(19),
      percentile: 99,
      budgetMs: 1_000,
      jobs: [
        { name: "poll", runs: 288, ms: 325 },
        { name: "spending", runs: 24, ms: 41 },
        { name: "watchdog", runs: 288, ms: 41 },
      ],
    });
  });

  test("has no record before the first measurement, and none once the last is over three hours old", async () => {
    expect(await published(at(18))).not.toHaveProperty("processor");
    await measured(19);
    expect(await published(at(19 + 3 * 60))).toHaveProperty("processor");
    expect(await published(at(19 + 3 * 60, 1))).not.toHaveProperty("processor");
  });
});

describe("freshness", () => {
  const FEEDS = ["a", "b"].map((url) => ({ url, format: "statuspage" as const }));
  /** A poll that reads the given feeds, and notes how fresh all were before it. */
  const poll = async (minute: number, read: readonly string[]) => {
    await startPoll(DB, at(minute), at(minute));
    await noteFreshness(DB, at(minute), FEEDS);
    await saveGathers(
      DB,
      at(minute),
      read.map((url) => ({
        url,
        at: at(minute),
        outcome: "read",
        reading: { states: new Map(), unnamed: "Operational" },
      })),
    );
  };

  test("each poll notes how long every source was fresh since the poll before", async () => {
    await poll(0, ["a"]);
    await poll(5, ["a", "b"]);
    await poll(10, ["a", "b"]);
    await poll(15, ["a"]);
    await poll(20, ["a"]);
    await poll(27, ["a", "b"]);
    await poll(60, ["a", "b"]);
    const noted = await rows<{ fresh_ms: number }>(
      "SELECT fresh_ms FROM polls ORDER BY scheduled_at",
    );
    expect(noted.map(({ fresh_ms }) => fresh_ms)).toEqual(
      // Feed b was last read at minute 10, so it went stale at minute 25.
      [null, 0, 5, 5, 5, 5, 15].map((minutes) => minutes && minutes * MINUTE),
    );
  });

  const freshness = async (minute: number) => (await reliability(at(minute))).freshness;

  test("the share covers every minute since the first poll, whether one ran or not", async () => {
    await saved([
      [0, 0, 2],
      [5, 0, 2],
      [10, 0, 2],
      [30, 0, 2],
    ]);
    expect(await freshness(36)).toEqual({
      underMinutes: 15,
      minutes: 30,
      freshMinutes: 15,
      percent: 50,
    });
    expect(await freshness(121)).toMatchObject({ minutes: 115, freshMinutes: 15, percent: 13.04 });
  });

  test("a gap at the start of the 30 days counts too", async () => {
    await saved([
      [-31 * DAY, 0, 2],
      [-29 * DAY, 0, 2, 15],
      [-29 * DAY + 5, 0, 2],
    ]);
    expect(await freshness(0)).toMatchObject({ minutes: 30 * DAY - 5, freshMinutes: 5 });
  });

  test("a poll that noted nothing counts as time without fresh sources", async () => {
    await saved([
      [0, 0, 2],
      [5, 0, 2, null],
      [10, 0, 2],
    ]);
    expect(await freshness(16)).toMatchObject({ minutes: 10, freshMinutes: 5 });
  });

  test("a poll that began after the next one counts its minutes only once", async () => {
    await saved([
      [0, 0, 2],
      [5, 0, 2],
      [10, 330, 332],
      [15, 0, 2, 10],
      [20, 0, 2],
    ]);
    expect(await freshness(26)).toMatchObject({ minutes: 20, freshMinutes: 20, percent: 100 });
  });
});

describe("the expected readings", () => {
  const FEEDS = feedsOf(SEED_CATALOG).map(({ url }) => url);
  const [first = "", second = ""] = FEEDS;
  /** A poll that reads every feed, except for those with another outcome or without an entry. */
  const poll = async (minute: number, others: Readonly<Record<string, "timeout" | null>> = {}) => {
    await saved([[minute, 2, 4]]);
    await saveGathers(
      DB,
      at(minute),
      FEEDS.filter((url) => others[url] !== null).map((url) => {
        const outcome = others[url];
        const reading = { states: new Map(), unnamed: "Operational" as const };
        return outcome
          ? { url, at: at(minute, 3), outcome, detail: "" }
          : { url, at: at(minute, 3), outcome: "read", reading };
      }),
    );
  };
  const readings = async (minute: number) => (await reliability(at(minute))).readings;

  test("are one of every feed for each poll that was due, and only what was read came", async () => {
    await poll(0);
    await poll(5, { [first]: "timeout", [second]: null });
    // The poll at minute 10 never ran, and the one at minute 20 counts once the next one is due.
    await poll(15);
    await poll(20, { [first]: "timeout" });
    await DB.prepare(
      "INSERT INTO gathers VALUES (?, 'https://retired.example.com/', '', 'read', '')",
    )
      .bind(iso(0))
      .run();
    const [expected, read] = [4 * FEEDS.length, 3 * FEEDS.length - 2];
    expect(await readings(21)).toEqual({ expected, read, percent: percentOf(read, expected, 2) });
  });

  test("a feed that joined later counts from then on", async () => {
    await poll(0, { [first]: null });
    await poll(5, { [first]: null });
    await poll(10);
    const expected = 3 * FEEDS.length - 2;
    expect(await readings(16)).toEqual({ expected, read: expected, percent: 100 });
  });

  test("start with the 30 days, whether a poll ran then or not", async () => {
    await poll(-31 * DAY);
    await poll(-29 * DAY);
    const expected = 30 * 288 * FEEDS.length;
    expect(await readings(0)).toMatchObject({ expected, read: FEEDS.length });
  });

  describe("by source", () => {
    const { pages } = SEED_CATALOG;
    const feedOf = (id: string, index = 0) => pages[id]?.feeds[index]?.url ?? "";
    const sources = async (now: Date) => (await reliability(now)).sources ?? [];
    const source = async (id: string, now: Date) =>
      (await sources(now)).filter(({ page }) => page === pages[id]?.url);

    test("each has its last good one and its longest time without one, the longest first", async () => {
      for (let minute = 0; minute < 60; minute += 5) {
        await poll(minute, {
          [feedOf("workos")]: "timeout",
          ...(minute > 30 && { [feedOf("meta")]: "timeout" }),
          ...(minute > 15 && minute < 40 && { [feedOf("cohere")]: "timeout" }),
          ...(minute < 15 && { [feedOf("deepseek")]: "timeout" }),
        });
      }
      const found = await sources(at(60));
      expect(found.slice(0, 5)).toEqual([
        { page: pages.workos?.url, lastReadAt: null, unreadSince: iso(0), longestGapMinutes: 60 },
        { page: pages.meta?.url, lastReadAt: iso(30, 3), unreadSince: null, longestGapMinutes: 30 },
        {
          page: pages.cohere?.url,
          lastReadAt: iso(55, 3),
          unreadSince: null,
          longestGapMinutes: 25,
        },
        {
          page: pages.deepseek?.url,
          lastReadAt: iso(55, 3),
          unreadSince: null,
          longestGapMinutes: 15,
        },
        {
          page: pages.openai?.url,
          lastReadAt: iso(55, 3),
          unreadSince: null,
          longestGapMinutes: 5,
        },
      ]);
      const read = Object.values(pages).filter(({ feeds }) => feeds.length > 0);
      expect(found.map(({ page }) => page).toSorted()).toEqual(
        [...new Set(read.map(({ url }) => url))].toSorted(),
      );
    });

    test("a page with several feeds counts as its worst one, also once that one is back", async () => {
      const never = { [feedOf("aws-us-west-2")]: "timeout" } as const;
      await poll(0, never);
      await poll(5, { ...never, [feedOf("openai", 1)]: "timeout" });
      await poll(10, { ...never, [feedOf("openai", 1)]: "timeout" });
      const worst = { lastReadAt: iso(0, 3), unreadSince: null, longestGapMinutes: 15 };
      expect(await source("openai", at(15))).toEqual([{ page: pages.openai?.url, ...worst }]);
      expect(await source("aws-us-east-1", at(15))).toEqual([
        { page: pages["aws-us-east-1"]?.url, ...worst, lastReadAt: null, unreadSince: iso(0) },
      ]);
      await poll(15, never);
      await PAGES.delete("engineering");
      expect(await source("openai", at(20))).toEqual([
        { page: pages.openai?.url, ...worst, lastReadAt: iso(15, 3) },
      ]);
    });

    test("a page counts from its longest silence while one of its feeds was never read", async () => {
      const [one, other] = [feedOf("openai"), feedOf("openai", 1)];
      await poll(0, { [other]: null });
      await poll(5, { [one]: "timeout", [other]: null });
      await poll(10, { [one]: "timeout", [other]: "timeout" });
      const silent = { page: pages.openai?.url, lastReadAt: null, unreadSince: iso(10) };
      expect(await source("openai", at(16))).toEqual([{ ...silent, longestGapMinutes: 16 }]);
      expect(await source("openai", at(40))).toEqual([{ ...silent, longestGapMinutes: 40 }]);
    });

    test("only the feeds that the board still reads count", async () => {
      await poll(0);
      await poll(5, { [feedOf("aws-us-west-2")]: null });
      const { "aws-us-west-2": west, ...others } = pages;
      if (west === undefined) throw new Error("The page has left the catalog.");
      const catalog = {
        ...SEED_CATALOG,
        pages: { ...others, "aws-us-west-2": { ...west, namedBy: null } },
      };
      await publishEngineering(DB, PAGES, catalog, at(10));
      const entry = await PAGES.get<EngineeringData>("engineering", "json");
      expect(entry?.reliability.sources?.find(({ page }) => page === west.url)).toMatchObject({
        lastReadAt: iso(5, 3),
        longestGapMinutes: 5,
      });
    });

    test("the last ones follow every run, and the time since then counts as well", async () => {
      await poll(55);
      await poll(60);
      const gone = "https://retired.example.com/";
      const { reliability: known, ...others } = await published(at(66));
      const retired = { page: gone, lastReadAt: null, unreadSince: null, longestGapMinutes: 5 };
      const more = [...(known.sources ?? []), retired];
      const entry = { ...others, reliability: { ...known, sources: more } };
      await PAGES.put("engineering", JSON.stringify(entry));
      await poll(75, { [feedOf("meta")]: "timeout" });
      const page = pages.meta?.url;
      const [first, ...rest] = await sources(at(85));
      expect(first).toEqual({
        page,
        lastReadAt: iso(60, 3),
        unreadSince: null,
        longestGapMinutes: 25,
      });
      expect(new Set(rest.map(({ lastReadAt }) => lastReadAt))).toEqual(new Set([iso(75, 3)]));
      expect(rest.map((one) => one.page)).not.toContain(gone);
      await poll(85);
      expect(await source("meta", at(86))).toEqual([
        { page, lastReadAt: iso(85, 3), unreadSince: null, longestGapMinutes: 25 },
      ]);
    });

    test("one that was never read has gone without one since its first try, in every run", async () => {
      const page = pages.meta?.url;
      const since = { page, lastReadAt: null, unreadSince: iso(10) };
      await poll(0, { [feedOf("meta")]: null });
      await poll(5, { [feedOf("meta")]: null, [feedOf("cohere")]: "timeout" });
      await poll(10, { [feedOf("meta")]: "timeout", [feedOf("cohere")]: "timeout" });
      expect(await source("meta", at(16))).toEqual([{ ...since, longestGapMinutes: 6 }]);
      await poll(40, { [feedOf("meta")]: "timeout" });
      expect((await sources(at(41)))[0]).toEqual({ ...since, longestGapMinutes: 31 });
      await poll(45);
      expect(await source("meta", at(46))).toEqual([
        { page, lastReadAt: iso(45, 3), unreadSince: null, longestGapMinutes: 31 },
      ]);
    });

    test("a silence counts from the start of the 30 days on", async () => {
      await poll(-31 * DAY);
      await poll(-DAY, { [feedOf("meta")]: "timeout" });
      const page = pages.meta?.url;
      expect(await source("meta", at(0))).toEqual([
        { page, lastReadAt: iso(-31 * DAY, 3), unreadSince: null, longestGapMinutes: 30 * DAY },
      ]);
    });
  });
});

describe("the accuracy figures", () => {
  const accuracy = async () => (await published(at(14 * 60))).accuracy;
  const insert = (table: string, ...values: (string | number | null)[][]) =>
    DB.batch(
      values.map((row) =>
        DB.prepare(`INSERT INTO ${table} VALUES (${row.map(() => "?").join(", ")})`).bind(...row),
      ),
    );
  const incidents = (...entries: [reference: string, opened: number, closed: number | null][]) =>
    insert(
      "incidents (reference, opened_at, closed_at, worst)",
      ...entries.map(([reference, opened, closed]) => [
        reference,
        iso(opened),
        closed === null ? null : iso(closed),
        "Down",
      ]),
    );

  test("without a record there's nothing to score", async () => {
    expect(await accuracy()).toEqual({
      window: { days: 30, from: iso(-29 * DAY), to: iso(14 * 60) },
      computedAt: iso(14 * 60),
      probes: { compared: 0, agreed: 0, agreementPercent: null, disagreements: 0 },
      unknown: { states: 0, unknown: 0, percent: null, causes: [] },
      cascades: { flagged: 0, confirmed: 0, list: [] },
    });
  });

  test("the probes and disagreements of 30 days count for each product of the catalog", async () => {
    await insert(
      "probe_days (reference, day, asked, answered, compared, agreed)",
      ["openai/api", "2026-11-27", 288, 288, 288, 0],
      ["openai/api", "2026-11-28", 288, 288, 288, 280],
      ["cohere/embed", "2026-12-27", 288, 288, 200, 199],
      ["cohere/retired", "2026-12-27", 288, 288, 288, 0],
    );
    await insert(
      "disagreements",
      ["openai/api", iso(-30 * DAY), iso(-29 * DAY + 60)],
      ["openai/api", iso(-29 * DAY), iso(-29 * DAY + 60)],
      ["cohere/embed", iso(0), null],
      ["cohere/retired", iso(0), null],
    );
    expect((await accuracy()).probes).toEqual({
      compared: 488,
      agreed: 479,
      agreementPercent: 98.15,
      disagreements: 2,
    });
  });

  describe("how often the board said Unknown", () => {
    const providers = SEED_CATALOG.providers.filter(({ id }) => id === "google" || id === "meta");
    /** The figures at 2 PM for four products: one without a feed, one that's Not listed, and two others. */
    const ofFour = async () =>
      (await accuracyOf(DB, { ...SEED_CATALOG, providers }, at(14 * 60))).unknown;
    const states = (...entries: [minute: number, reference: string, state: State][]) =>
      insert(
        "states",
        ...entries.map(([minute, reference, state]) => [reference, iso(minute), state]),
      );
    /** What the feeds of a status page answered at a poll, the preferred one first. */
    const answers = (minute: number, page: string, ...outcomes: Gather["outcome"][]) =>
      insert(
        "gathers",
        ...(SEED_CATALOG.pages[page]?.feeds ?? []).map(({ url }, index) => [
          iso(minute),
          url,
          iso(minute),
          outcomes[index] ?? "read",
          null,
        ]),
      );
    const [first, second, third, latest] = [13 * 60 + 45, 13 * 60 + 50, 13 * 60 + 55, 14 * 60];

    test("the cause is what the product's feed answered at that poll", async () => {
      await saved([first, second, third, latest].map((minute) => [minute, 1, 2]));
      await answers(first, "openai", "timeout", "refused");
      await answers(first, "claude", "refused");
      await answers(second, "claude", "unreachable");
      await answers(first, "cohere", "malformed");
      await answers(first, "spacexsi", "read");
      await answers(latest, "openai", "timeout");
      await states(
        [first, "openai/api", "Unknown"],
        [second, "openai/api", "Operational"],
        [first, "openai/chatgpt", "Unknown"],
        [first, "anthropic/claude-api", "Unknown"],
        [second, "anthropic/claude-api", "Unknown"],
        [first, "cohere/command", "Unknown"],
        // This one has no feed, and the next one had another feed then.
        [first, "google/gemini-api", "Unknown"],
        [second, "google/gemini-api", "Unknown"],
        [third, "google/gemini-api", "Unknown"],
        [first, "spacexsi/grok", "Unknown"],
        [first, "meta/muse", "Not listed"],
        // Neither a provider nor a product that has left the catalog counts, nor the latest poll.
        [first, "openai", "Unknown"],
        [first, "cohere/retired", "Unknown"],
        [latest, "openai/api", "Unknown"],
      );
      expect((await accuracy()).unknown).toEqual({
        states: 11,
        unknown: 9,
        percent: 81.81,
        causes: [
          { cause: "no feed", states: 4, percent: 36.36 },
          { cause: "timeout", states: 2, percent: 18.18 },
          { cause: "unknown format", states: 1, percent: 9.09 },
          { cause: "HTTP error", states: 1, percent: 9.09 },
          { cause: "no connection", states: 1, percent: 9.09 },
        ],
      });
    });

    test("a missed poll counts for the products of the last one once its readings are too old", async () => {
      const early = 13 * 60;
      // The other polls left no record, and the last one never finished.
      await saved([
        [early, 1, 2],
        [early + 5, 1, 2],
        [third, 1, null],
      ]);
      await states(
        [early, "meta/model-api", "Operational"],
        [early + 5, "meta/model-api", "Operational"],
        [early + 5, "meta/muse", "Not listed"],
        [early + 5, "google/gemini-api", "Unknown"],
      );
      const missed = (third - (early + 5)) / 5 - 3;
      expect(await ofFour()).toEqual({
        states: 4 + 3 * missed,
        unknown: 1 + 2 * missed,
        percent: 60,
        causes: [
          { cause: "missed poll", states: 2 * missed, percent: 56 },
          { cause: "no feed", states: 1, percent: 4 },
        ],
      });
    });

    test("up to three missed polls in a row leave every state as it was", async () => {
      await saved([first - 30, first - 10, latest - 5].map((minute) => [minute, 1, 2]));
      await states([first - 30, "meta/model-api", "Operational"]);
      expect(await ofFour()).toEqual({ states: 1, unknown: 0, percent: 0, causes: [] });
    });

    test("the states before a silence are read by their product and their time", async () => {
      const prepare = vi.spyOn(DB, "prepare");
      await ofFour();
      const [query = ""] = prepare.mock.calls.flat().filter((sql) => sql.includes("AS silence"));
      prepare.mockRestore();
      const explained = DB.prepare(`EXPLAIN QUERY PLAN ${query}`).bind("[]", "[]", "[]");
      const { results: plan } = await explained.all<{ detail: string }>();
      expect(plan.map(({ detail }) => detail)).toContain(
        "SEARCH states USING PRIMARY KEY (reference=? AND scheduled_at=?)",
      );
    });

    test("a silence that began before the 30 days counts from their start", async () => {
      const start = -29 * DAY;
      await saved([
        [start - 60, 1, 2],
        [start - 30, 1, 2],
        [start - 25, 1, null],
        [start + 30, 1, 2],
        [14 * 60 - 5, 1, 2],
      ]);
      await states(
        [start - 60, "cohere/command", "Operational"],
        [start - 30, "meta/model-api", "Operational"],
        [start - 25, "google/gemini-api", "Unknown"],
      );
      expect(await ofFour()).toMatchObject({ states: 6, unknown: 6 });
    });

    test("only the polls of the 30 days count", async () => {
      const start = -29 * DAY;
      await saved([start - 5, start].map((minute) => [minute, 1, 2]));
      await states(
        [start - 5, "google/gemini-api", "Unknown"],
        [start, "google/gemini-api", "Unknown"],
      );
      const missed = 29 * 288 + 14 * 12 - 1 - 3;
      expect(await ofFour()).toMatchObject({
        states: 1 + missed,
        causes: [{ states: missed }, { cause: "no feed", states: 1 }],
      });
    });
  });

  /** Cloudflare's status page wrote about network trouble between these two minutes. */
  const written = async (from: number, to: number) => {
    const notice: Notice = {
      id: "1",
      title: "Network trouble",
      startedAt: iso(from),
      endedAt: iso(to),
      components: [],
      steps: [],
    };
    await insert("notices", ["cloudflare", "1", iso(to), JSON.stringify(notice)]);
    await insert("histories", ["cloudflare", iso(-6 * DAY), iso(0), null]);
  };

  test("a cascade is confirmed once the platform's status page has written about it", async () => {
    await written(-60, -30);
    await incidents(
      ...(["cloudflare", "cloudflare/network", "openai", "openai/api"] as const).flatMap(
        (reference): [string, number, number][] => [
          [reference, -55, -25],
          [reference, -5 * DAY, -5 * DAY + 60],
        ],
      ),
      ["aws", -20, null],
      ["aws/us-east-1", -20, null],
      ["spacexsi", -15, null],
      ["spacexsi/grok", -15, null],
      ["perplexity", -10, null],
      ["perplexity/agent-api", -10, null],
    );
    const { flagged, confirmed, list } = (await accuracy()).cascades;
    expect([flagged, confirmed]).toEqual([3, 1]);
    expect(list).toEqual([
      {
        startedAt: iso(-20),
        endedAt: null,
        platform: "AWS",
        providers: ["SpaceXSI", "Perplexity"],
        confirmed: null,
      },
      {
        startedAt: iso(-55),
        endedAt: iso(-25),
        platform: "Cloudflare",
        providers: ["OpenAI"],
        confirmed: true,
      },
      {
        startedAt: iso(-5 * DAY),
        endedAt: iso(-5 * DAY + 60),
        platform: "Cloudflare",
        providers: ["OpenAI"],
        confirmed: false,
      },
    ]);
  });

  test("a cascade stays confirmed while it reaches into the 30 days", async () => {
    await written(-40 * DAY, -39 * DAY);
    await incidents(
      ...["cloudflare", "cloudflare/network", "openai", "openai/api"].map(
        (reference): [string, number, number] => [reference, -40 * DAY, -1],
      ),
    );
    expect((await accuracy()).cascades).toMatchObject({ flagged: 1, confirmed: 1 });
  });

  test("only what the board itself found within the 30 days counts as flagged", async () => {
    const cascade = (opened: number, closed: number) =>
      incidents(
        ...["cloudflare", "cloudflare/network", "openai/api"].map(
          (reference): [string, number, number] => [reference, opened, closed],
        ),
      );
    await cascade(-29 * DAY - 60, -29 * DAY - 1);
    expect((await accuracy()).cascades.flagged).toBe(0);
    await PAGES.delete("engineering");
    await cascade(-60, -30);
    await DB.prepare("UPDATE incidents SET source = 'import'").run();
    expect((await accuracy()).cascades.flagged).toBe(0);
  });
});
