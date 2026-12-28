import { describe, expect, test, type TaskMeta } from "vitest";
import type { TestModule } from "vitest/node";
import { buildReport, CHECKS, countTests, type Results } from "../tools/build-report.ts";

/** A test file as Vitest reports it. */
const file = (project: string, ...tests: { state: string; meta?: TaskMeta }[]) =>
  ({
    project: { name: project },
    children: {
      allTests: () =>
        tests.map(({ state, meta = {} }) => ({ result: () => ({ state }), meta: () => meta })),
    },
  }) as unknown as TestModule;

test("a run counts the tests that passed in each project, and what the scans found", () => {
  const passed = { state: "passed" };
  const scanned = (issues: number) => ({ scanned: { scans: 6, issues } });
  expect(
    countTests([
      file("node", passed, passed),
      file("node", passed, { state: "skipped" }),
      file("workers", passed),
      file("browser chart", passed, { state: "passed", meta: scanned(0) }),
      file("browser orbit", passed, { state: "failed", meta: scanned(2) }),
    ]),
  ).toEqual({ passed: { node: 3, workers: 1, browser: 3 }, scans: 12, issues: 2 });
});

/** A file as istanbul counts it, with as many lines, functions and statements. */
const counted = (covered: number, total: number) => ({
  lines: { covered, total },
  functions: { covered, total },
  statements: { covered, total },
});

describe("the report of a build", () => {
  const results: Results = {
    tests: { passed: { node: 1103, workers: 212, browser: 94 }, scans: 324, issues: 0 },
    coverage: {
      total: {
        lines: { covered: 2435, total: 2500 },
        functions: { covered: 385, total: 400 },
        statements: { covered: 2911, total: 3000 },
      },
      "/home/runner/work/board/src/domain/feeds/aws.ts": counted(1999, 2000),
      "/home/runner/work/board/tools/gates/git.ts": counted(90, 100),
      "/home/runner/work/board/tools/readme.ts": counted(50, 99),
      "/home/runner/work/board/src/site/index.ts": counted(385, 400),
    },
    speed: {
      "http://localhost:1/": { performance: 98, accessibility: 100 },
      "http://localhost:2/": { performance: 97, accessibility: 100 },
    },
    rules: [
      {
        title: "Count a cascade while its platform is in trouble",
        pullRequest: "https://github.com/onwike/ai-frontier-status/pull/128",
        tests: "https://github.com/onwike/ai-frontier-status/commit/1a2b3c4",
        code: "https://github.com/onwike/ai-frontier-status/commit/5d6e7f8",
      },
    ],
    checks: {
      check_runs: [
        { name: "Build report", conclusion: null },
        ...CHECKS.map((name) => ({ name, conclusion: "success" })),
      ],
    },
  };
  const build = {
    commit: "1a2b3c4",
    run: "https://github.com/onwike/ai-frontier-status/actions/runs/1",
    now: new Date("2026-12-17T18:31:00Z"),
  };

  test("holds what each of its checks found", () => {
    expect(buildReport(results, build)).toEqual({
      computedAt: "2026-12-17T18:31:00.000Z",
      commit: "1a2b3c4",
      run: "https://github.com/onwike/ai-frontier-status/actions/runs/1",
      checks: ["Types and lint", "Tests", "Speed", "Secret scan", "PII gate"],
      tests: { unit: 1103, workers: 212, browser: 94 },
      coverage: {
        overall: { lines: 97.4, functions: 96.25, statements: 97.03, target: 75 },
        trustCritical: { lines: 99.47, functions: 99.47, statements: 99.47, target: 95 },
      },
      accessibility: { standard: "WCAG 2.2 AA", scans: 324, issues: 0 },
      lighthouse: { pages: 2, lowest: 97, highest: 100 },
      rules: results.rules,
    });
  });

  test.each(CHECKS)("needs the check %s to have passed", (check) => {
    for (const conclusion of ["failure", "cancelled", "skipped", null]) {
      const check_runs = results.checks.check_runs.map((run) =>
        run.name === check ? { ...run, conclusion } : run,
      );
      expect(() => buildReport({ ...results, checks: { check_runs } }, build)).toThrow(check);
    }
  });

  test("takes a check that passed once for passed while it runs again", () => {
    const check_runs = [{ name: "Tests", conclusion: null }, ...results.checks.check_runs];
    expect(() => buildReport({ ...results, checks: { check_runs } }, build)).not.toThrow();
  });

  const { tests } = results;
  test.each<[string, Partial<Results>]>([
    ["unit tests", { tests: { ...tests, passed: { workers: 212, browser: 94 } } }],
    ["Worker tests", { tests: { ...tests, passed: { node: 1103, browser: 94 } } }],
    ["browser tests", { tests: { ...tests, passed: { node: 1103, workers: 212 } } }],
    ["scans", { tests: { ...tests, scans: 0 } }],
    ["scores", { speed: {} }],
    ["trust-critical code", { coverage: { total: counted(385, 400) } }],
    ["status rules", { rules: [] }],
  ])("needs %s", (name, change) => {
    expect(() => buildReport({ ...results, ...change }, build)).toThrow(name);
  });
});
