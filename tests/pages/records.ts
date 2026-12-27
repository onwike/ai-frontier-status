import type { EngineeringData } from "../../src/pages/engineering-data.ts";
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
    off: false,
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
        database: run(0),
        snapshots: run(0),
        cache: run(1),
        email: { ...run(0), succeededAt: text(at(8, 2).getTime()), limitMinutes: 26 * 60 },
        switch: run(-3),
      },
    },
  };
}

/** The same board before its first poll. */
export function noRecords(now = READER.now): EngineeringData {
  const computedAt = now.toISOString();
  const window = { days: 30, from: computedAt, to: computedAt };
  const { reliability, accuracy, runs } = records(now);
  const never = { succeededAt: null, limitMinutes: 15, off: false };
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
      alarms: [],
    },
    accuracy: {
      ...accuracy,
      computedAt,
      probes: { compared: 0, agreed: 0, agreementPercent: null, disagreements: 0 },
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
        database: never,
        snapshots: never,
        cache: { ...never, succeededAt: computedAt },
        email: never,
        switch: never,
      },
    },
  };
}
