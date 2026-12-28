import { count, each, ShapeError, text, time, translate, type Fields } from "./shape.ts";

/** What a Worker logged in the same words, whatever the numbers, times and ids in them. */
export interface Finding {
  worker: string;
  level: "warning" | "error";
  /** The words with a sign for each number, time and id. */
  pattern: string;
  /** The words of the latest entry. */
  message: string;
  firstAt: string;
  lastAt: string;
  count: number;
}

const LEVELS = { warn: "warning", error: "error" } as const;

/** Reads the rows of the logs, one for each text, and joins those that are the same finding. */
export function readFindings(rows: unknown): Finding[] {
  const findings = new Map<string, Finding>();
  for (const finding of each(rows, "data", findingIn)) {
    const key = JSON.stringify([finding.worker, finding.level, finding.pattern]);
    const same = findings.get(key);
    findings.set(key, same ? joined(same, finding) : finding);
  }
  return [...findings.values()];
}

function findingIn(row: Fields, place: string): Finding {
  if (typeof row["words"] !== "string") throw new ShapeError(`${place}.words isn't text.`);
  const line = lineOf(row["words"]);
  return {
    worker: text(row["worker"], `${place}.worker`),
    level: translate(row["level"], LEVELS, `${place}.level`),
    pattern: cut(VARYING.reduce((words, varying) => words.replace(varying, "#"), line)),
    message: cut(line),
    firstAt: utc(row["firstAt"], `${place}.firstAt`),
    lastAt: utc(row["lastAt"], `${place}.lastAt`),
    count: count(row["count"], `${place}.count`),
  };
}

const joined = (one: Finding, other: Finding): Finding => ({
  ...(one.lastAt > other.lastAt ? one : other),
  firstAt: one.firstAt < other.firstAt ? one.firstAt : other.firstAt,
  count: one.count + other.count,
});

/** Reads how many runs each schedule had, and the processor time that they needed. */
export const readProcessorTimes = (rows: unknown) =>
  each(rows, "data", (row, place) => ({
    cron: text(row["cron"], `${place}.cron`),
    runs: count(row["runs"], `${place}.runs`),
    ms: count(row["ms"], `${place}.ms`),
  }));

/** Reads how many requests went to the board, and how many to the account's Workers. */
export function readRequests(rows: unknown): { board: number; account: number } {
  const [requests] = each(rows, "data", (row, place) => ({
    board: count(row["board"], `${place}.board`),
    account: count(row["account"], `${place}.account`),
  }));
  if (requests === undefined) throw new ShapeError("data is empty.");
  return requests;
}

/** UUIDs, long words with a digit in them, short names of days and months, AM and PM, and numbers. */
const VARYING = [
  /\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi,
  /\b(?=\w*\d)\w{16,}(?:-\w+)*/g,
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|[AP]M)\b/g,
  /[-+]?\d+(?:[.,:]\d+)*/g,
];

/** The places in the code that stand behind the words of an error. */
const STACK = /(?<=\S)\s{4,}at .*/s;

const lineOf = (words: string): string =>
  words
    .replace(STACK, "")
    .replace(/[\s\u0085]+/g, " ")
    .trim();

/** A line has 300 characters at most. */
const cut = (line: string): string => line.replace(/^(.{299}).{2,}$/u, "$1…");

/** The times of the logs are UTC and don't say so. */
const utc = (value: unknown, place: string): string => time(`${text(value, place)}Z`, place);
