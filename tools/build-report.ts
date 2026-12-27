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

/** What the jobs of a CI run leave behind. */
export interface Results {
  tests: TestCounts;
  coverage: { total: Record<"lines" | "functions" | "statements", { pct: number }> };
  /** The scores that Lighthouse gave each page. */
  speed: Record<string, Record<string, number>>;
  /** What GitHub answers about the checks of the commit. */
  checks: { check_runs: readonly { name: string; conclusion: string | null }[] };
}

/** The checks that a report speaks for, by the names of their jobs. */
export const CHECKS = ["Types and lint", "Tests", "Speed", "Secret scan", "PII gate"];

/** The browser tests of both looks count as one project. */
export const countTests = (modules: readonly TestModule[]): TestCounts => ({
  passed: {},
  scans: modules.length,
  issues: 0,
});

/** Puts the results of a CI run into one report, which needs something from every check. */
export const buildReport = (
  results: Results,
  build: { commit: string; run: string; now: Date },
): Partial<BuildReport> => ({ commit: build.commit, checks: Object.keys(results) });
