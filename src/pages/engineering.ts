import type { Catalog } from "../domain/catalog.ts";
import { inWords } from "../domain/posture.ts";
import { isUpToDate, WINDOW_DAYS } from "../domain/reliability.ts";
import { monthOf } from "../domain/spending.ts";
import type { ReportedState } from "../domain/state.ts";
import { alarmsOf, subjectsIn, type Alarm } from "./alarms.ts";
import { COPY } from "./copy.ts";
import {
  recordAt,
  type Accuracy,
  type BuildReport,
  type Processor,
  type Records,
  type Reliability,
  type RuleChange,
  type Run,
  type UnknownStates,
} from "./engineering-data.ts";
import { DAY_MS, dollars, HOUR_MS, MINUTE_MS } from "./figures.ts";
import { folded, type Folded } from "./products.ts";
import { capitalized, listed } from "./sentences.ts";
import type { SpendingData } from "./spending-data.ts";
import { dateAndTimeOf, lengthOf, sinceOf, type Reader } from "./time.ts";

const LINES = COPY.engineering;

/** A figure, and the address of the record it comes from. */
export interface Figure {
  text: string;
  source: string;
}

/** A line of text with figures in it. */
export type Line = readonly (string | Figure)[];

/** A figure with its name. Without a value, the text says so. */
export interface Stat {
  name: string;
  value: string | Figure;
  state: ReportedState | null;
}

/** A share as a bar, with the line that names it. */
export interface Share {
  share: number;
  state: ReportedState;
  line: Line;
}

/** What the engineering page shows. What has no record yet is null, empty or without a value. */
export interface EngineeringPage {
  stats: readonly Stat[];
  reliability: ReliabilityPart | null;
  gates: {
    heading: readonly [string, string];
    all: readonly Gate[];
    coverage: readonly Covered[];
    rules: Folded<Change>;
  } | null;
  stages: readonly Stage[];
  rules: readonly { title: string; text: Line }[];
  accuracy: AccuracyPart | null;
  cost: readonly Stat[];
}

/** The cells of a table's row. */
type Row = readonly (string | Figure)[];

export interface AccuracyPart {
  stats: readonly Stat[];
  /** Null before the first poll. */
  cascades: readonly Row[] | null;
  /** How often the board said Unknown, with a row for each cause. */
  unknown: { share: Line; causes: readonly Row[] } | null;
}

export interface ReliabilityPart {
  target: Line;
  timing: Timing | null;
  budget: Share | null;
  policy: Line;
  freshness: Share | null;
  readings: Share | null;
  sources: readonly Source[];
  processor: { budget: Line; jobs: readonly { name: string; time: Figure }[] } | null;
  alarms: Folded<Alarm> | null;
}

/** A status page that the board reads, under the name of its owner. */
export interface Source {
  name: string;
  lastRead: string;
  longestGap: Figure;
}

/** The worst that happened to the polls of each hour, one column for each of the reader's days. */
export interface Timing {
  days: number;
  cells: Record<Outcome, readonly { day: number; hour: number }[]>;
  /** The first day, the one in the middle and the last. */
  dates: readonly string[];
  /** What the picture shows, for a screen reader. */
  summary: string;
  /** The hours with a late or a missed poll. */
  rows: readonly { time: string; value: Figure }[];
}

type Outcome = "onTime" | "late" | "missed";

/** A check that the code of a release has to pass, with what it found and what that proves. */
export interface Gate {
  mark: string;
  name: string;
  check: string;
  result: Figure;
  proves: string;
}

/** How much of some code the tests cover, next to its target. */
export interface Covered {
  name: string;
  target: Line;
  share: Share;
}

/** A change of the status rules, with links to the commit of its failing test and to that of its code. */
export interface Change {
  title: string;
  commits: readonly { name: string; label: string; href: string }[];
}

/** A step on the way from a source to the page. */
export interface Stage {
  name: string;
  parts: readonly Part[];
}

/** What does the work there, and its last run where it leaves a record of one. */
export interface Part {
  id: PartName;
  name: string;
  note: string;
  text: string;
  run: { state: ReportedState | null; text: string | Figure } | null;
  link?: { href: string; name: string };
}

type PartName = keyof typeof LINES.flow.parts;

/** A line whose figures stand in brackets. Without a record, they're text like the rest. */
const lineOf = (text: string, record: keyof Records | null): Line =>
  text
    .split(/[[\]]/)
    .map((part, index) =>
      record !== null && index % 2 === 1 ? { text: part, source: recordAt(record) } : part,
    );

const statOf = (
  name: string,
  text: string | null,
  record: keyof Records,
  state: ReportedState | null = null,
): Stat => ({
  name,
  value: text === null ? COPY.noData : { text, source: recordAt(record) },
  state,
});

const counted = (count: number): string => count.toLocaleString("en-US");
const inPercent = (value: number, decimals: number): string => `${value.toFixed(decimals)}%`;
const inMs = (time: number): string => `${counted(time)} ms`;

/** Figures of 30 days, or null once they're too old to count. */
const upToDate = <T extends Reliability | Accuracy>(figures: T | undefined, { now }: Reader) =>
  figures && isUpToDate(figures.computedAt, now) ? figures : null;

export function engineeringPage(
  { runs, build, spending, processor, ...figures }: Partial<Records>,
  catalog: Catalog,
  reader: Reader,
  hasPipeline = false,
): EngineeringPage {
  const reliability = upToDate(figures.reliability, reader);
  const accuracy = upToDate(figures.accuracy, reader);
  return {
    stats: reliability ? statsOf(reliability) : [],
    reliability: reliability ? reliabilityOf(reliability, processor, catalog, reader) : null,
    gates: build ? gatesOf(build) : null,
    stages: stagesOf(runs?.parts ?? {}, catalog, reader, hasPipeline),
    rules: LINES.handling.rules.map(({ title, text }) => ({
      title,
      text: lineOf(text, runs ? "runs" : null),
    })),
    accuracy: accuracy ? accuracyOf(accuracy, reader) : null,
    cost: costOf(spending ?? {}, reader),
  };
}

function statsOf({ polls, targetPercent }: Reliability): Stat[] {
  const { onTimePercent: onTime, typicalSeconds: typical, run, missed } = polls;
  const { stats } = LINES;
  const isMet = onTime !== null && onTime >= targetPercent;
  return [
    statOf(
      stats.onTime,
      onTime === null ? null : inPercent(onTime, 1),
      "reliability",
      isMet ? "Operational" : null,
    ),
    statOf(stats.run, counted(run), "reliability"),
    statOf(stats.typical, typical === null ? null : `${typical.toFixed(1)} s`, "reliability"),
    statOf(stats.missed, counted(missed), "reliability", missed > 0 ? "Down" : null),
  ];
}

function reliabilityOf(
  data: Reliability,
  processor: Processor | undefined,
  catalog: Catalog,
  reader: Reader,
): ReliabilityPart {
  const { errorBudget: budget, freshness, readings, sources = [], polls } = data;
  const target = `${String(data.targetPercent)}%`;
  const { reliability: lines } = LINES;
  return {
    target: lineOf(lines.target(target), "reliability"),
    timing: polls.expected === 0 ? null : timingOf(data, reader),
    budget:
      budget.allowed === 0
        ? null
        : {
            share: budget.spent ? 1 : budget.used / budget.allowed,
            state: budget.spent ? "Down" : "Degraded",
            line: lineOf(lines.used(counted(budget.used), counted(budget.allowed)), "reliability"),
          },
    policy: lineOf(lines.policy(target, counted(budget.allowedInFullWindow)), "reliability"),
    freshness: shareOf(freshness.percent, lines.fresh),
    readings: shareOf(readings?.percent ?? null, lines.read),
    sources: sourcesOf(sources, catalog, reader),
    processor: processor ? processorOf(processor) : null,
    alarms:
      polls.expected === 0 && data.alarms.length === 0
        ? null
        : foldedAlarms(alarmsOf(data.alarms, catalog, reader)),
  };
}

const JOB_NAMES: ReadonlyMap<string, string> = new Map(Object.entries(LINES.reliability.jobs));

const processorOf = ({ budgetMs, jobs }: Processor) => ({
  budget: lineOf(LINES.reliability.processor.budget(inMs(budgetMs)), "processor"),
  jobs: jobs.map(({ name, ms }) => ({
    name: JOB_NAMES.get(name) ?? name,
    time: { text: inMs(ms), source: recordAt("processor") },
  })),
});

/** This many alarms stand in view, and more while they're open. */
const MOST_ALARMS = 3;

function foldedAlarms(alarms: readonly Alarm[]): Folded<Alarm> {
  const open = alarms.filter(({ cleared }) => cleared === LINES.reliability.open);
  return folded(alarms, Math.max(MOST_ALARMS, open.length));
}

/** The share that went well, or null while there is none. */
const shareOf = (percent: number | null, words: (share: string) => string): Share | null =>
  percent === null
    ? null
    : {
        share: percent / 100,
        state: "Operational",
        line: lineOf(words(inPercent(percent, 2)), "reliability"),
      };

function sourcesOf(
  sources: Required<Reliability>["sources"],
  catalog: Catalog,
  reader: Reader,
): Source[] {
  const names = subjectsIn(catalog);
  return sources.map(({ page, lastReadAt, longestGapMinutes }) => ({
    name: names.get(page) ?? page,
    lastRead: lastReadAt === null ? COPY.noData : sinceOf(new Date(lastReadAt), reader),
    longestGap: { text: lengthOf(longestGapMinutes * MINUTE_MS), source: recordAt("reliability") },
  }));
}

function timingOf({ window, hours, polls }: Reliability, reader: Reader): Timing {
  const troubled = new Map(hours.map((hour) => [Date.parse(hour.from), hour]));
  const clock = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: reader.zone,
  });
  const [from, to] = [Date.parse(window.from), Date.parse(window.to)];
  const dates: string[] = [];
  const cells: Record<Outcome, { day: number; hour: number }[]> = {
    onTime: [],
    late: [],
    missed: [],
  };
  const start = Math.floor((to - WINDOW_DAYS * DAY_MS) / HOUR_MS) * HOUR_MS;
  for (let at = start; at < to; at += HOUR_MS) {
    const [date = "", hour] = clock.format(at).split(", ");
    if (dates.at(-1) !== date) dates.push(date);
    if (at + HOUR_MS <= from) continue;
    const { late = 0, missed = 0 } = troubled.get(at) ?? {};
    const outcome = missed > 0 ? "missed" : late > 0 ? "late" : "onTime";
    cells[outcome].push({ day: dates.length - 1, hour: Number(hour) });
  }
  return {
    days: dates.length,
    cells,
    dates: [0, 0.5, 1].map((share) => dates[Math.floor(share * (dates.length - 1))] ?? ""),
    summary: LINES.reliability.timingSummary(counted(polls.late), counted(polls.missed)),
    rows: hours.map(({ from: hour, late, missed }) => ({
      time: dateAndTimeOf(new Date(hour), reader),
      value: {
        text: LINES.reliability.troubled(counted(late), counted(missed)),
        source: recordAt("reliability"),
      },
    })),
  };
}

function gatesOf({ tests, coverage, accessibility, lighthouse, rules = [] }: BuildReport) {
  const { gates: lines } = LINES;
  const { lowest, highest } = lighthouse;
  const found = (text: string): Figure => ({ text, source: recordAt("build") });
  const passed = (count: number): Figure => found(lines.passed(counted(count)));
  const scores =
    lowest === highest ? String(lowest) : lines.scores(String(lowest), String(highest));
  const all = [
    { ...lines.unit, result: passed(tests.unit) },
    { ...lines.workers, result: passed(tests.workers) },
    { ...lines.browser, result: passed(tests.browser) },
    { ...lines.accessibility, result: found(lines.issues(counted(accessibility.issues))) },
    { ...lines.lighthouse, result: found(scores) },
  ];
  return {
    heading: lines.heading(inWords(all.length)),
    all,
    coverage: coverageOf(coverage),
    rules: folded(rules.flatMap(changeOf), MOST_CHANGES),
  };
}

/** This many changes of the status rules stand in view, and the older ones behind a line. */
const MOST_CHANGES = 6;

/** A change stands on the page under a line of its own, and stays out without one. */
const changeOf = ({ title: commitTitle, tests, code }: RuleChange): Change[] => {
  const { rules: lines } = LINES.gates;
  const title = lines.titles[commitTitle];
  if (title === undefined) return [];
  const commit = (name: string, href: string) => ({ name, label: `${name}, ${title}`, href });
  return [{ title, commits: [commit(lines.tests, tests), commit(lines.code, code)] }];
};

const coverageOf = (coverage: BuildReport["coverage"]): Covered[] =>
  (["trustCritical", "overall"] as const).flatMap((part) => {
    const { coverage: words } = LINES.gates;
    const found = coverage[part];
    return found
      ? {
          name: words[part],
          target: lineOf(words.target(`${String(found.target)}%`), "build"),
          share: {
            share: found.lines / 100,
            state: found.lines < found.target ? "Degraded" : "Operational",
            line: lineOf(words.lines(inPercent(found.lines, 2)), "build"),
          },
        }
      : [];
  });

const STAGES: readonly [keyof typeof LINES.flow.stages, readonly PartName[]][] = [
  ["sources", ["sources", "probes"]],
  ["workers", ["poller", "logs"]],
  ["storage", ["database", "snapshots", "cache"]],
  ["out", ["site", "admin", "email"]],
  ["watchdog", ["switch"]],
];

function stagesOf(
  runs: Partial<Record<PartName, Run>>,
  { providers, platforms }: Catalog,
  reader: Reader,
  hasPipeline: boolean,
): Stage[] {
  const { stages, parts } = LINES.flow;
  const pipeline = { href: "/contact#pipeline", name: parts.email.pipeline };
  return STAGES.map(([stage, ids]) => ({
    name: stages[stage],
    parts: ids.map((id) => {
      const { name, note, text } = parts[id];
      const run = runs[id];
      return {
        id,
        name,
        note: typeof note === "string" ? note : note(providers.length, platforms.length),
        text,
        run: run ? runOf(run, reader) : null,
        ...(id === "email" && hasPipeline && { link: pipeline }),
      };
    }),
  }));
}

function runOf({ succeededAt, limitMinutes }: Run, reader: Reader) {
  const { flow: lines } = LINES;
  if (succeededAt === null) return { state: null, text: COPY.noData };
  const at = new Date(succeededAt);
  const isOverdue = reader.now.getTime() - at.getTime() > limitMinutes * MINUTE_MS;
  const [state, word] = isOverdue
    ? (["Degraded", lines.overdue] as const)
    : (["Operational", lines.succeeded] as const);
  return { state, text: { text: `${sinceOf(at, reader)} · ${word}`, source: recordAt("runs") } };
}

function accuracyOf({ probes, cascades, unknown }: Accuracy, reader: Reader): AccuracyPart {
  const { accuracy: lines } = LINES;
  const { agreementPercent: agreement, disagreements } = probes;
  const said = (confirmed: boolean | null) =>
    confirmed === null ? COPY.noData : confirmed ? lines.yes : lines.no;
  return {
    stats: [
      statOf(lines.agreement, agreement === null ? null : inPercent(agreement, 2), "accuracy"),
      statOf(lines.flagged, counted(cascades.flagged), "accuracy"),
      statOf(lines.confirmed, counted(cascades.confirmed), "accuracy"),
      statOf(lines.disagreements, counted(disagreements), "accuracy"),
    ],
    cascades:
      unknown?.states === 0 && cascades.list.length === 0
        ? null
        : cascades.list.map(({ startedAt, platform, providers, confirmed }) => [
            { text: dateAndTimeOf(new Date(startedAt), reader), source: recordAt("accuracy") },
            platform,
            listed(providers),
            said(confirmed),
          ]),
    unknown: unknown ? unknownOf(unknown) : null,
  };
}

function unknownOf({ percent, causes }: UnknownStates): AccuracyPart["unknown"] {
  if (percent === null) return null;
  const source = recordAt("accuracy");
  return {
    share: lineOf(LINES.accuracy.unknownShare(inPercent(percent, 2)), "accuracy"),
    causes: causes.map((one) => [
      capitalized(one.cause),
      { text: counted(one.states), source },
      { text: inPercent(one.percent, 2), source },
    ]),
  };
}

/** The figures of a record hold for its own month and day (UTC) alone. */
function costOf(record: Partial<SpendingData>, { now }: Reader): Stat[] {
  const { cost: lines } = LINES;
  const { computedAt = "", month, spentDollars = null, estimatedDollars = 0, tokensToday } = record;
  const spent = month === monthOf(now) ? spentDollars : null;
  const isEstimate = spent !== null && estimatedDollars > 0;
  const tokens = computedAt.startsWith(now.toISOString().slice(0, 10)) ? tokensToday : undefined;
  return [
    statOf(
      isEstimate ? `${lines.spent} · ${lines.estimate}` : lines.spent,
      spent === null ? null : dollars(spent),
      "spending",
    ),
    statOf(lines.tokens, tokens === undefined ? null : counted(tokens), "spending"),
  ];
}
