import type { TestModule } from "vitest/node";
import type { BuildReport } from "../src/pages/engineering-data.ts";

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

/** Puts the results of a CI run into one report, which needs something from every check. */
export function buildReport(
  { tests, speed, checks }: Results,
  { commit, run, now }: { commit: string; run: string; now: Date },
): BuildReport {
  const { node: unit = 0, workers = 0, browser = 0 } = tests.passed;
  const scores = Object.values(speed).flatMap((page) => Object.values(page));
  const passed = checks.check_runs.filter(({ conclusion }) => conclusion === "success");
  const counts = {
    "unit tests": unit,
    "Worker tests": workers,
    "browser tests": browser,
    scans: tests.scans,
    scores: scores.length,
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
    coverage: {},
    accessibility: { standard: "WCAG 2.2 AA", scans: tests.scans, issues: tests.issues },
    lighthouse: {
      pages: Object.keys(speed).length,
      lowest: Math.min(...scores),
      highest: Math.max(...scores),
    },
  };
}
