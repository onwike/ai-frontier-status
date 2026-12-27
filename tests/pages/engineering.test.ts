import { describe, expect, test } from "vitest";
import type { EngineeringData } from "../../src/pages/engineering-data.ts";
import { engineeringPage, type Line } from "../../src/pages/engineering.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { noRecords, records } from "./records.ts";
import { READER } from "./sample.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const page = (data: EngineeringData | null = records(), reader = READER) =>
  engineeringPage(data, SEED_CATALOG, reader);
/** A line as the reader sees it, with its figures in brackets. */
const written = (line: Line) =>
  line.map((part) => (typeof part === "string" ? part : `[${part.text}]`)).join("");
const partsOf = (shown = page()) => shown.stages.flatMap(({ parts }) => parts);
const runOf = (name: string, shown = page()) => partsOf(shown).find(({ id }) => id === name)?.run;

describe("how a status reaches the page", () => {
  test("the parts stand in five stages", () => {
    expect(page().stages.map(({ name, parts }) => [name, parts.map((part) => part.name)])).toEqual([
      ["Sources", ["Official status pages", "Probes"]],
      ["Scheduled Workers", ["Poller", "Summarizer"]],
      ["Storage", ["D1", "R2", "KV"]],
      ["Out", ["Public Worker", "Email"]],
      ["Watchdog", ["Dead-man’s switch"]],
    ]);
    expect(partsOf()[0]?.note).toBe("8 providers, 6 platforms");
  });

  test("each part says when it last succeeded", () => {
    const source = "/engineering/runs.json";
    expect(runOf("poller")).toEqual({
      state: "Operational",
      text: { text: "1:30 PM · succeeded", source },
    });
    expect(runOf("email")).toMatchObject({ text: { text: "8:02 AM · succeeded" } });
    expect(runOf("site")).toBeNull();
  });

  test("a part is overdue past its own limit", () => {
    const later = page(records(), { ...READER, now: new Date(READER.now.getTime() + 20 * MINUTE) });
    expect(runOf("poller", later)).toMatchObject({
      state: "Degraded",
      text: { text: "1:30 PM · overdue" },
    });
    expect(runOf("email", later)).toMatchObject({ state: "Operational" });
    const tomorrow = page(records(), {
      ...READER,
      now: new Date(READER.now.getTime() + 24 * HOUR),
    });
    expect(runOf("email", tomorrow)).toMatchObject({
      state: "Degraded",
      text: { text: "Dec 17, 8:02 AM · overdue" },
    });
  });

  test("a part that a setting has switched off says so", () => {
    const { runs, ...others } = records();
    const summarizer = { ...runs.parts.summarizer, off: true };
    const shown = page({ ...others, runs: { ...runs, parts: { ...runs.parts, summarizer } } });
    expect(runOf("summarizer", shown)).toEqual({ state: null, text: "Off" });
  });
});

test("the one rule with a number leads to its record", () => {
  expect(page().rules.map(({ text }) => written(text))).toEqual([
    "Probes confirm the official status.",
    "Any reading older than [15 minutes] shows as Unknown.",
    "Every state on the board comes from an official status page.",
    "When a status page doesn’t list a product, the board shows Not listed with the product’s probe results beside it.",
  ]);
});

test("a new board has no run yet, and one without records leaves the runs out", () => {
  expect(runOf("poller", page(noRecords()))).toEqual({ state: null, text: "No data" });
  const { stages, rules } = page(null);
  expect(stages.flatMap(({ parts }) => parts).every(({ run }) => run === null)).toBe(true);
  expect(rules[1] && written(rules[1].text)).toBe(
    "Any reading older than 15 minutes shows as Unknown.",
  );
});
