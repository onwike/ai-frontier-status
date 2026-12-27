import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { expectedProtection } from "../tools/protection/github.ts";

interface Step {
  uses?: string;
  run?: string;
}
interface Job {
  name?: string;
  environment?: unknown;
  permissions?: Record<string, string>;
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
}

const directory = join(import.meta.dirname, "../.github/workflows");
const files = readdirSync(directory).map((name) => {
  const text = readFileSync(join(directory, name), "utf8");
  return { name, text, workflow: parse(text) as Workflow };
});

describe.each(files)("$name", ({ text, workflow }) => {
  const jobs = Object.values(workflow.jobs);

  test("starts with no permissions and grants them job by job", () => {
    expect(workflow.permissions).toEqual({});
    for (const job of jobs) expect(job.permissions).toBeDefined();
  });

  test("pins every action to a full commit SHA with its version beside it", () => {
    const uses = text.split("\n").filter((line) => /^\s*(?:- )?uses:/.test(line));
    for (const line of uses) {
      expect(line).toMatch(/uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });

  test("never runs a pull request's code with this repository's access", () => {
    expect(Object.keys(workflow.on)).not.toContain("pull_request_target");
  });

  test("deploys nothing from a pull request", () => {
    if (!("pull_request" in workflow.on)) return;
    for (const job of jobs) {
      expect(job.environment).toBeUndefined();
      for (const step of job.steps) expect(step.run ?? "").not.toMatch(/wrangler/);
    }
  });

  test("puts no pull request text or run input into a script", () => {
    for (const { run } of jobs.flatMap((job) => job.steps)) {
      expect(run ?? "").not.toMatch(/\$\{\{/);
    }
  });
});

test("CI checks the addresses that the Wrangler files open", () => {
  const steps = files
    .flatMap(({ workflow }) => Object.values(workflow.jobs))
    .flatMap(({ steps }) => steps);
  expect(steps.map(({ run }) => run)).toContain("node tools/bin/deploy-check.ts");
});

test("every check the branch rulesets require comes from a workflow", () => {
  const names = files.flatMap(({ workflow }) =>
    Object.values(workflow.jobs).map(({ name }) => name),
  );
  const statuses = files.flatMap(({ text }) =>
    [...text.matchAll(/set_status (gate\/\w+)/g)].map((match) => match[1]),
  );
  const required = expectedProtection().rulesets.flatMap(({ rules }) =>
    rules.flatMap((rule) =>
      ((rule.parameters?.["required_status_checks"] ?? []) as { context: string }[]).map(
        ({ context }) => context,
      ),
    ),
  );
  expect(required.length).toBeGreaterThan(0);
  expect([...names, ...statuses]).toEqual(expect.arrayContaining(required));
});
