import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STALE_AFTER_MINUTES } from "../src/domain/freshness.ts";

/** The three rules behind the board, each with the file and the name of the test that proves it. */
const RULES = [
  {
    rule: "The provider's official status page sets each state. Probes confirm the official status.",
    file: "tests/domain/board.test.ts",
    test: "the official page alone sets each state",
  },
  {
    rule: `Any reading older than ${String(STALE_AFTER_MINUTES)} minutes shows as Unknown.`,
    file: "tests/domain/official.test.ts",
    test: "an older reading is unknown",
  },
  {
    rule: "A cascade starts only when a component that a product depends on reports degraded performance or an outage.",
    file: "tests/domain/cascade.test.ts",
    test: "a cascade starts only at a part that a product depends on",
  },
];

/** The parts of the README that come from the repository's own files, under the names of their markers. */
export function readmeFacts(): Record<string, string> {
  return { rules: ruleList(), tests: testFacts() };
}

/** Fills every generated part of the README. An unknown marker or a missing part fails. */
export function renderReadme(readme: string, facts: Record<string, string>): string {
  const used = new Set<string>();
  const rendered = readme.replace(
    /<!-- generated:([\w-]+) -->[\s\S]*?<!-- \/generated:\1 -->/g,
    (_part, name: string) => {
      const fact = facts[name];
      if (fact === undefined) throw new Error(`The README has an unknown part: ${name}.`);
      used.add(name);
      return `<!-- generated:${name} -->\n\n${fact}\n\n<!-- /generated:${name} -->`;
    },
  );
  const missing = Object.keys(facts).filter((name) => !used.has(name));
  if (missing.length > 0) throw new Error(`The README has no part for: ${missing.join(", ")}.`);
  return rendered;
}

function ruleList(): string {
  return RULES.map(({ rule, file, test }, index) => {
    if (!read(file).includes(`"${test}`)) {
      throw new Error(`${file} has no test named "${test}".`);
    }
    return `${String(index + 1)}. ${rule}<br>Test: [${test}](${file})`;
  }).join("\n");
}

function testFacts(): string {
  const targets = JSON.parse(read("config/coverage.json")) as {
    overall: number;
    trustCritical: number;
  };
  return (
    `The build fails when the tests cover less than ${String(targets.overall)}% of the code, or less than ` +
    `${String(targets.trustCritical)}% of the status rules and the repository's own checks.`
  );
}

function read(path: string): string {
  return readFileSync(join(import.meta.dirname, "..", path), "utf8");
}
