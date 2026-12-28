import { matchesGlob } from "node:path";
import type { TestModule } from "vitest/node";
import targets from "../config/coverage.json" with { type: "json" };
import { percentOf } from "../src/domain/reliability.ts";
import type { BuildReport, Coverage, RuleChange } from "../src/pages/engineering-data.ts";

declare module "vitest" {
  interface TaskMeta {
    /** What the accessibility scans of a test came to. */
    scanned?: Scanned;
  }
}

export interface Scanned {
  scans: number;
  issues: number;
}

/** How many tests passed in each project, and what the accessibility scans in them came to. */
export interface TestCounts extends Scanned {
  passed: Record<string, number>;
}

type Counted = Record<"lines" | "functions" | "statements", { covered: number; total: number }>;

/** What the jobs of a CI run leave behind. */
export interface Results {
  tests: TestCounts;
  /** What the tests cover of each file, by its path, and of all files together. */
  coverage: { total: Counted } & Record<string, Counted>;
  /** The scores that Lighthouse gave each page. */
  speed: Record<string, Record<string, number>>;
  /** What the history says about the changes of the status rules. */
  rules: RuleChange[];
  /** What GitHub answers about the checks of the commit. */
  checks: { check_runs: readonly { name: string; conclusion: string | null }[] };
}

/** The checks that a report speaks for, by the names of their jobs. */
export const CHECKS = ["Types and lint", "Tests", "Speed", "Secret scan", "PII gate"];

/** The browser tests of both looks count as one project. */
export function countTests(modules: readonly TestModule[]): TestCounts {
  const counts: TestCounts = { passed: {}, scans: 0, issues: 0 };
  for (const { project, children } of modules) {
    const [name = ""] = project.name.split(" ");
    for (const test of children.allTests()) {
      const { scans, issues } = test.meta().scanned ?? { scans: 0, issues: 0 };
      counts.scans += scans;
      counts.issues += issues;
      if (test.result().state === "passed") counts.passed[name] = (counts.passed[name] ?? 0) + 1;
    }
  }
  return counts;
}

/** How much of these files the tests cover together. */
function covered(files: readonly Counted[], target: number): Coverage {
  const shareOf = (measure: keyof Counted): number => {
    const sum = (count: "covered" | "total") =>
      files.reduce((all, file) => all + file[measure][count], 0);
    return percentOf(sum("covered"), sum("total"), 2) ?? 0;
  };
  return {
    lines: shareOf("lines"),
    functions: shareOf("functions"),
    statements: shareOf("statements"),
    target,
  };
}

const isTrustCritical = (path: string): boolean =>
  targets.trustCriticalPaths.some((pattern) => matchesGlob(path, `**/${pattern}`));

/** Puts the results of a CI run into one report, which needs something from every check. */
export function buildReport(
  { tests, coverage, speed, rules, checks }: Results,
  { commit, run, now }: { commit: string; run: string; now: Date },
): BuildReport {
  const { node: unit = 0, workers = 0, browser = 0 } = tests.passed;
  const files = Object.entries(coverage).flatMap(([path, file]) =>
    isTrustCritical(path) ? file : [],
  );
  const trustCritical = covered(files, targets.trustCritical);
  const scores = Object.values(speed).flatMap((page) => Object.values(page));
  const passed = checks.check_runs.filter(({ conclusion }) => conclusion === "success");
  const counts = {
    "unit tests": unit,
    "Worker tests": workers,
    "browser tests": browser,
    scans: tests.scans,
    scores: scores.length,
    "trust-critical code": trustCritical.lines,
    "status rules": rules.length,
  };
  const missing = [
    ...CHECKS.filter((check) => !passed.some(({ name }) => name === check)),
    ...Object.entries(counts).flatMap(([name, count]) => (count === 0 ? name : [])),
  ];
  if (missing.length > 0) throw new Error(`The report has nothing from: ${missing.join(", ")}.`);
  return {
    computedAt: now.toISOString(),
    commit,
    run,
    checks: CHECKS,
    tests: { unit, workers, browser },
    coverage: { overall: covered([coverage.total], targets.overall), trustCritical },
    accessibility: { standard: "WCAG 2.2 AA", scans: tests.scans, issues: tests.issues },
    lighthouse: {
      pages: Object.keys(speed).length,
      lowest: Math.min(...scores),
      highest: Math.max(...scores),
    },
    rules,
  };
}
