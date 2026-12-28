import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { CHECKS } from "../tools/build-report.ts";
import { expectedProtection } from "../tools/protection/github.ts";

interface Step {
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  name?: string;
  if?: string;
  needs?: string | string[];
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

  test("checks out this repository alone", () => {
    for (const { uses, with: inputs, run } of jobs.flatMap((job) => job.steps)) {
      if (uses?.startsWith("actions/checkout@")) {
        expect(inputs).not.toHaveProperty("repository");
        expect(inputs).not.toHaveProperty("submodules");
      }
      expect(run ?? "").not.toMatch(/\b(clone|submodule|curl|wget)\b/);
    }
  });

  test("installs only what the lockfile names", () => {
    const commands = jobs
      .flatMap(({ steps }) => steps)
      .flatMap(({ run }) => [...(run ?? "").matchAll(/\bnp[mx] (\S+)/g)])
      .map(([, command]) => command);
    expect(["ci", "run", "test", "audit", "wrangler"]).toEqual(expect.arrayContaining(commands));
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

test("CI reports on each push to dev and main once all its checks have passed", () => {
  const ci = files.find(({ name }) => name === "ci.yml")?.workflow;
  const { report, ...checks } = ci?.jobs ?? {};
  expect(ci?.on["push"]).toEqual({ branches: ["dev", "main"] });
  expect(report?.if).toBe("github.event_name == 'push'");
  expect(report?.needs).toEqual(Object.keys(checks));
});

describe("the report of a build", () => {
  const ci = files.find(({ name }) => name === "ci.yml")?.workflow;
  const { steps = [] } = ci?.jobs["report"] ?? {};

  test("reads the checks of its commit once the gates are done", () => {
    expect(steps.map(({ run }) => run)).toContainEqual(
      expect.stringMatching(/gh run watch "\$gates" .*--exit-status\n.*\/check-runs/),
    );
  });

  test("has the whole history to look for the tests of each rule", () => {
    const checkout = steps.find(({ uses }) => uses?.startsWith("actions/checkout@"));
    expect(checkout?.with).toMatchObject({ "fetch-depth": 0 });
  });

  test("goes to the place where the site build looks for one", () => {
    const kept = steps.find(({ uses }) => uses?.startsWith("actions/upload-artifact@"))?.with;
    expect(kept).toEqual({ name: "build", path: "dist/build.json" });
    const command = readFileSync(join(import.meta.dirname, "../tools/bin/build-site.ts"), "utf8");
    expect(command).toContain('buildSite("dist/site", "dist/build.json")');
  });
});

test("every check in the report of a build comes from a workflow", () => {
  const jobs = files.flatMap(({ workflow }) => Object.values(workflow.jobs));
  expect(jobs.map(({ name }) => name)).toEqual(expect.arrayContaining(CHECKS));
});

test("a deploy waits for the checks of its commit and for its environment", () => {
  const deploy = files.find(({ name }) => name === "deploy.yml")?.workflow;
  expect(deploy?.on).toEqual({ push: { branches: ["dev", "main"] } });
  const { checks, ...others } = deploy?.jobs ?? {};
  expect(checks?.if).toBe("vars.DEPLOYS == 'on'");
  for (const job of Object.values(others)) expect(job.needs).toBe("checks");
  const holders = files
    .flatMap(({ workflow }) => Object.values(workflow.jobs))
    .filter(({ steps }) => steps.some(({ env }) => "CLOUDFLARE_API_TOKEN" in (env ?? {})));
  expect(holders).toHaveLength(1);
  expect(holders[0]?.environment).toMatchObject({
    name: "${{ github.ref_name == 'main' && 'production' || 'preview' }}",
  });
});

test("a deploy checks the Wrangler files of its environment before it changes anything", () => {
  const deploy = files.find(({ name }) => name === "deploy.yml")?.workflow;
  const step = deploy?.jobs["deploy"]?.steps.find(({ run }) => run?.includes("wrangler"));
  expect(step?.run).toMatch(/^node tools\/bin\/deploy-check\.ts "\$TARGET"\n/);
});

test("a deploy names its commit, which the footer shows", () => {
  const deploy = files.find(({ name }) => name === "deploy.yml")?.workflow;
  const commands = deploy?.jobs["deploy"]?.steps.map(({ run = "" }) => run).join("\n");
  expect(commands?.match(/wrangler deploy .*/g)).toEqual([
    'wrangler deploy --config "wrangler.$worker.jsonc" --env "$TARGET" --tag "${GITHUB_SHA::7}"',
  ]);
});

test("a deploy ends with a look at the deployed site", () => {
  const deploy = files.find(({ name }) => name === "deploy.yml")?.workflow;
  expect(deploy?.jobs["deploy"]?.steps.at(-1)?.run).toContain("node tools/bin/smoke-test.ts");
});

test("a pull request meets the error budget at each push and each change of its labels", () => {
  const { on, jobs } = files.find(({ name }) => name === "error-budget.yml")?.workflow ?? {};
  const types = ["opened", "synchronize", "reopened", "labeled", "unlabeled"];
  expect(on).toEqual({ pull_request: { types } });
  expect(jobs?.["error-budget"]?.if).toBe("vars.SITE_ORIGIN != ''");
});
