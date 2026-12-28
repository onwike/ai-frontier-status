import type { BuildReport, EngineeringData } from "../../src/pages/engineering-data.ts";
import type { SpendingData } from "../../src/pages/spending-data.ts";
import { at, READER } from "./sample.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** What the board has recorded about itself at 1:31 PM: 26 late polls, two missed ones and a cascade. */
export function records(now = READER.now): EngineeringData {
  const slot = Math.floor(now.getTime() / (5 * MINUTE)) * 5 * MINUTE;
  const text = (time: number) => new Date(time).toISOString();
  const hour = (daysAgo: number, hourOfDay: number, late: number, missed = 0) => ({
    from: text(at(hourOfDay).getTime() - daysAgo * DAY),
    late,
    missed,
  });
  const run = (minute: number, limitMinutes = 15) => ({
    succeededAt: text(slot + minute * MINUTE + 2_000),
    limitMinutes,
  });
  const source = (page: string, longestGapMinutes: number, readAt = new Date(slot + 2_000)) => ({
    page,
    lastReadAt: readAt.toISOString(),
    unreadSince: null,
    longestGapMinutes,
  });
  return {
    reliability: {
      window: { days: 30, from: text(slot - 30 * DAY), to: text(slot) },
      computedAt: text(at(13).getTime() + 2_000),
      targetPercent: 99.5,
      polls: {
        everyMinutes: 5,
        expected: 8640,
        run: 8638,
        onTime: 8612,
        late: 26,
        missed: 2,
        onTimePercent: 99.6,
        typicalSeconds: 1.8,
      },
      errorBudget: { allowed: 43, used: 28, spent: false, allowedInFullWindow: 43 },
      hours: [
        hour(26, 2, 2),
        hour(23, 4, 3),
        hour(21, 8, 2),
        hour(20, 18, 1),
        hour(18, 23, 4),
        hour(13, 4, 0, 2),
        hour(12, 0, 3),
        hour(9, 16, 1),
        hour(6, 7, 5),
        hour(3, 8, 2),
        hour(2, 23, 1),
        hour(0, 13, 2),
      ],
      freshness: { underMinutes: 15, minutes: 43195, freshMinutes: 43170, percent: 99.94 },
      readings: { expected: 155_520, read: 155_457, percent: 99.95 },
      sources: [
        source("https://status.cloud.google.com/", 56, at(12, 35, 2)),
        source("https://status.deepseek.com/", 15),
        source("https://dev.meta.ai/status", 15),
        source("https://status.openai.com/", 10),
        source("https://status.claude.com/", 10),
        source("https://status.x.ai/", 10),
        source("https://status.cohere.com/", 10),
        source("https://status.perplexity.com/", 10),
        source("https://azure.status.microsoft/en-us/status", 10),
        source("https://health.aws.amazon.com/health/status", 10),
        source("https://ocistatus.oraclecloud.com/", 10),
        source("https://www.cloudflarestatus.com/", 10),
        source("https://status.workos.com/", 10),
      ],
      alarms: [
        {
          kind: "stale source",
          subject: "https://status.cloud.google.com/incidents.json",
          raisedAt: text(at(12, 52).getTime()),
          clearedAt: null,
        },
        {
          kind: "overdue job",
          subject: "summaries",
          raisedAt: text(at(4, 17).getTime() - 13 * DAY),
          clearedAt: text(at(4, 27).getTime() - 13 * DAY),
        },
      ],
    },
    accuracy: {
      window: { days: 30, from: text(at(-5).getTime() - 29 * DAY), to: text(slot) },
      computedAt: text(at(13).getTime() + 2_000),
      probes: {
        compared: 112_300,
        agreed: 112_262,
        agreementPercent: 99.96,
        disagreements: 3,
      },
      unknown: {
        states: 162_906,
        unknown: 8_661,
        percent: 5.31,
        causes: [
          { cause: "no feed", states: 8_572, percent: 5.26 },
          { cause: "timeout", states: 53, percent: 0.03 },
          { cause: "missed poll", states: 36, percent: 0.02 },
        ],
      },
      cascades: {
        flagged: 3,
        confirmed: 1,
        list: [
          {
            startedAt: text(at(13, 10).getTime()),
            endedAt: null,
            platform: "Cloudflare",
            providers: ["OpenAI", "SpaceXSI", "Perplexity"],
            confirmed: true,
          },
          {
            startedAt: text(at(9, 40).getTime() - 8 * DAY),
            endedAt: text(at(11, 5).getTime() - 8 * DAY),
            platform: "AWS",
            providers: ["Anthropic"],
            confirmed: null,
          },
          {
            startedAt: text(at(20, 25).getTime() - 19 * DAY),
            endedAt: text(at(20, 45).getTime() - 19 * DAY),
            platform: "Google Cloud",
            providers: ["Google Gemini", "Cohere"],
            confirmed: false,
          },
        ],
      },
    },
    processor: {
      window: { hours: 24, from: text(at(13).getTime() - DAY), to: text(at(13).getTime()) },
      computedAt: text(at(13, 19).getTime()),
      percentile: 99,
      budgetMs: 1_000,
      jobs: [
        { name: "poll", runs: 288, ms: 325 },
        { name: "probes", runs: 288, ms: 96 },
        { name: "summaries", runs: 288, ms: 71 },
        { name: "spending", runs: 24, ms: 41 },
        { name: "real-requests", runs: 24, ms: 36 },
        { name: "watchdog", runs: 288, ms: 33 },
        { name: "clean-up", runs: 1, ms: 24 },
        { name: "log-scan", runs: 1, ms: 21 },
        { name: "processor-time", runs: 24, ms: 18 },
      ],
    },
    runs: {
      computedAt: text(slot + MINUTE + 3_000),
      everyMinutes: 5,
      staleAfterMinutes: 15,
      snapshotDays: 30,
      providers: 8,
      platforms: 6,
      parts: {
        sources: run(0),
        probes: run(-4),
        poller: run(0),
        summarizer: run(-2),
        logs: { ...run(0), succeededAt: text(at(6, 44).getTime() + 5_000), limitMinutes: 25 * 60 },
        database: run(0),
        snapshots: run(0),
        cache: run(1),
        email: { ...run(0), succeededAt: text(at(8, 2).getTime()), limitMinutes: 26 * 60 },
        switch: run(-3),
      },
    },
  };
}

const REPOSITORY = "https://github.com/onwike/ai-frontier-status";
const CHANGES = [
  "Show how often the board said Unknown, and why",
  "Show the share of expected readings",
  "Measure and show the processor time of the collector's jobs",
  "Count a cascade while its platform is in trouble",
  "Show only records that are current and readable",
  "Count the reliability figures over the whole window",
  "Name every failure by its own state",
  "Score the probes and the cascades of 30 days",
  "Count late and missed polls against the schedule",
  "Publish the data behind the pages",
  "Keep figures for each hour",
  "Add availability",
  "Add cascades",
  "Show the probe results",
  "Set the official states",
];

/** The address of a commit, with an id of its own for every number. */
const commitAt = (number: number): string => {
  const digits = Array.from(
    { length: 40 },
    (_, place) => Math.floor(Math.abs(Math.sin(40 * number + place)) * 1_000) % 16,
  );
  return `${REPOSITORY}/commit/${digits.map((digit) => digit.toString(16)).join("")}`;
};

/** What CI found out about the build that shows the sample. */
export const build = (): BuildReport => ({
  computedAt: at(9).toISOString(),
  commit: "1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d",
  run: "https://github.com/onwike/ai-frontier-status/actions/runs/1",
  checks: ["Types and lint", "Tests", "Speed", "Secret scan", "PII gate"],
  tests: { unit: 1103, workers: 212, browser: 94 },
  coverage: {
    overall: { lines: 97.41, functions: 96.3, statements: 97.02, target: 75 },
    trustCritical: { lines: 99.72, functions: 100, statements: 99.31, target: 95 },
  },
  accessibility: { standard: "WCAG 2.2 AA", scans: 324, issues: 0 },
  lighthouse: { pages: 16, lowest: 97, highest: 100 },
  rules: CHANGES.map((title, index) => ({
    title,
    pullRequest: `${REPOSITORY}/pull/${String(128 - 4 * index)}`,
    tests: commitAt(2 * index),
    code: commitAt(2 * index + 1),
  })),
});

/** The same report from a run that noted less. */
export function olderBuild(): BuildReport {
  const { computedAt, commit, run, checks, tests, accessibility, lighthouse } = build();
  return {
    ...{ computedAt, commit, run, checks, tests, accessibility, lighthouse },
    coverage: { lines: 97.41, functions: 96.3, statements: 97.02 } as BuildReport["coverage"],
  };
}

/** The same board before its first poll. */
export function noRecords(now = READER.now): EngineeringData {
  const computedAt = now.toISOString();
  const window = { days: 30, from: computedAt, to: computedAt };
  const { reliability, accuracy, runs } = records(now);
  const never = { succeededAt: null, limitMinutes: 15 };
  return {
    reliability: {
      ...reliability,
      window,
      computedAt,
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
    },
    accuracy: {
      ...accuracy,
      computedAt,
      probes: { compared: 0, agreed: 0, agreementPercent: null, disagreements: 0 },
      unknown: { states: 0, unknown: 0, percent: null, causes: [] },
      cascades: { flagged: 0, confirmed: 0, list: [] },
    },
    runs: {
      ...runs,
      computedAt,
      parts: {
        sources: never,
        probes: never,
        poller: never,
        summarizer: never,
        logs: never,
        database: never,
        snapshots: never,
        cache: { ...never, succeededAt: computedAt },
        email: never,
        switch: never,
      },
    },
  };
}

/** What the board's AI calls have cost this month, and the tokens of the day. */
export const spending = (now = READER.now): SpendingData => ({
  computedAt: now.toISOString(),
  month: now.toISOString().slice(0, 7),
  spentDollars: 4.27,
  estimatedDollars: 0.38,
  tokensToday: 48_210,
});
