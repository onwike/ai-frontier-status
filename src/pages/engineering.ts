import type { Catalog } from "../domain/catalog.ts";
import type { ReportedState } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import type { EngineeringData, Run } from "./engineering-data.ts";
import { MINUTE_MS } from "./figures.ts";
import { sinceOf, type Reader } from "./time.ts";

const LINES = COPY.engineering;

/** A figure, and the address of the record it comes from. */
export interface Figure {
  text: string;
  source: string;
}

/** A line of text with figures in it. */
export type Line = readonly (string | Figure)[];

/** What the engineering page shows. */
export interface EngineeringPage {
  stages: readonly Stage[];
  rules: readonly { title: string; text: Line }[];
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
}

type PartName = keyof typeof LINES.flow.parts;

const recordAt = (name: keyof EngineeringData): string => `/engineering/${name}.json`;

/** A line whose figures stand in brackets. Without a record, they're text like the rest. */
const lineOf = (text: string, record: keyof EngineeringData | null): Line =>
  text
    .split(/[[\]]/)
    .map((part, index) =>
      record !== null && index % 2 === 1 ? { text: part, source: recordAt(record) } : part,
    );

const counted = (count: number): string => count.toLocaleString("en-US");

export function engineeringPage(
  data: EngineeringData | null,
  catalog: Catalog,
  reader: Reader,
): EngineeringPage {
  return {
    stages: stagesOf(data?.runs.parts ?? {}, catalog, reader),
    rules: LINES.handling.rules.map(({ title, text }) => ({
      title,
      text: lineOf(text, data && "runs"),
    })),
  };
}

const STAGES: readonly [keyof typeof LINES.flow.stages, readonly PartName[]][] = [
  ["sources", ["sources", "probes"]],
  ["workers", ["poller", "summarizer"]],
  ["storage", ["database", "snapshots", "cache"]],
  ["out", ["site", "email"]],
  ["watchdog", ["switch"]],
];

function stagesOf(
  runs: Partial<Record<PartName, Run>>,
  { providers, platforms }: Catalog,
  reader: Reader,
): Stage[] {
  const { stages, parts } = LINES.flow;
  return STAGES.map(([stage, ids]) => ({
    name: stages[stage],
    parts: ids.map((id) => {
      const { name, note, text } = parts[id];
      const run = runs[id];
      return {
        id,
        name,
        note:
          typeof note === "string"
            ? note
            : note(counted(providers.length), counted(platforms.length)),
        text,
        run: run ? runOf(run, reader) : null,
      };
    }),
  }));
}

function runOf({ succeededAt, limitMinutes, off }: Run, reader: Reader) {
  const { flow: lines } = LINES;
  if (off) return { state: null, text: lines.off };
  if (succeededAt === null) return { state: null, text: COPY.noData };
  const at = new Date(succeededAt);
  const isOverdue = reader.now.getTime() - at.getTime() > limitMinutes * MINUTE_MS;
  const [state, word] = isOverdue
    ? (["Degraded", lines.overdue] as const)
    : (["Operational", lines.succeeded] as const);
  return { state, text: { text: `${sinceOf(at, reader)} · ${word}`, source: recordAt("runs") } };
}
