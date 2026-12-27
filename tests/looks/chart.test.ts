import { describe, expect, test } from "vitest";
import { chart } from "../../src/looks/chart/look.ts";
import { frameOf } from "../../src/pages/frame.ts";
import type { PageData } from "../../src/pages/data.ts";
import { liveBoard } from "../../src/pages/live-board.ts";
import { READER } from "../pages/sample.ts";
import { scenarios } from "../pages/scenarios.ts";
import { compact, wordsOf } from "./markup.ts";

const SITE = { owner: { name: "Jane Doe" }, version: undefined };
const PAGE = { path: "/", name: "Live board", description: "" };

function draw(data: PageData): string {
  const frame = frameOf(data, READER, SITE, PAGE);
  return compact(chart.frame(frame, chart.liveBoard(liveBoard(data, READER, "24h"))).text);
}
const pageOf = (scenario: string): string => {
  const make = scenarios[scenario];
  if (make === undefined) throw new Error(`There is no scenario ${scenario}.`);
  return draw(make(READER.now));
};
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
describe.each(Object.keys(scenarios))("the Live board, %s", (scenario) => {
  const page = pageOf(scenario);

  test("is whole markup without a style of its own or a value that is missing", () => {
    const open: string[] = [];
    for (const [, close, name = "", self] of page.matchAll(/<(\/?)([a-zA-Z0-9]+)[^>]*?(\/?)>/g)) {
      if (self === "/" || ["br", "input"].includes(name)) continue;
      if (close === "") open.push(name);
      else expect(open.pop()).toBe(name);
    }
    expect(open).toEqual([]);
    expect(page).not.toMatch(/ style=|undefined|null|NaN|Infinity|\[object/);
  });

  test("shows each provider and each platform once, with its state in words", () => {
    expect(count(page, /<li class="row (operational|degraded|down|unknown)"/g)).toBe(8);
    expect(count(page, /<li class="platform (operational|degraded|down|unknown)"/g)).toBe(6);
    expect(count(page, /<div class="panel" data-panel="[a-z-]+"/g)).toBe(14);
  });

  test("doesn't name the look", () => {
    expect(page).not.toMatch(/orbit|chart/i);
  });
});

test("the fixed lines are all there", () => {
  const words = wordsOf(pageOf("quiet"));
  for (const line of [
    "Skip to content",
    "Live status for frontier AI providers and the cloud platforms they run on.",
    "01 · Providers AI providers",
    "All 8 Issues only Search providers and pages",
    "24 h availability Nominal response",
    "02 · Platforms What they run on",
    "Upstream Services",
    "Select a provider to see what it runs on and what runs on it.",
    "Operational Degraded Down Unknown Depends on Probe",
    "03 · History Availability across all providers 24 hours 7 days 30 days 12 months",
    "Hover over, tap, or use Earlier and Later to read a bar’s capture time in your time zone.",
    "An independent status board for frontier AI providers.",
    "Jane Doe builds and runs this board.",
  ]) {
    expect(words).toContain(line);
  }
});

test("trouble that spreads shows in the wires, their dots and the timeline", () => {
  const page = pageOf("cascade");
  expect(count(page, /<path class="wire troubled"/g)).toBe(3);
  expect(count(page, /<circle class="packet"/g)).toBe(3);
  expect(page).toContain('<span class="marked degraded">that depend on it report');
  expect(wordsOf(page)).toContain("How the degradation spread 1:10 PM to 1:30 PM");
  expect(pageOf("quiet")).not.toMatch(/packet|wire troubled|spread-line/);
});

test("a limited endpoint shows its word, and one that is down keeps the arm of the probe", () => {
  const page = pageOf("limited");
  expect(page).toMatch(/<p class="no-trace ?"><span>Restricted<\/span><\/p>/);
  expect(page).toMatch(/<p class="no-trace dashed"><span>Down<\/span><\/p>/);
  expect(count(pageOf("quiet"), /<svg class="arm/g) - count(page, /<svg class="arm/g)).toBe(1);
});

test("a name from the catalog can't bring markup into the page", () => {
  const data = scenarios.quiet?.(READER.now);
  if (data === undefined) throw new Error("There is no quiet scenario.");
  const name = `"><script>alert(1)</script>`;
  const providers = data.catalog.providers.map((provider) => ({ ...provider, name }));
  const page = draw({ ...data, catalog: { ...data.catalog, providers } });
  expect(page).not.toContain("<script");
  expect(wordsOf(page)).toContain(name);
});
