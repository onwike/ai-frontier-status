import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { NEEDS_MAINTAINER, runGate, type GateName } from "../../tools/gates/gate.ts";
import { listEntry } from "../../tools/gates/hash-list.ts";
import { testRepository } from "./repository.ts";

const planted = (file: string): string =>
  readFileSync(join(import.meta.dirname, "planted", file), "utf8").trim();
const UNLISTED = planted("pii-value-unlisted.txt");
const LISTED = planted("pii-value-listed.txt");
const TERM = planted("terms-value.txt");

const run = (gate: GateName, repo: string, more: Partial<Parameters<typeof runGate>[0]> = {}) =>
  runGate({ gate, repo, storedList: "", needsStoredList: false, ...more });

const pullRequestFile = (repo: string, title: string, body: string | null): string => {
  const path = join(repo, ".git", "event.json");
  writeFileSync(path, JSON.stringify({ pull_request: { title, body } }));
  return path;
};

describe("PII gate", () => {
  test("a commit that adds a planted address fails, and the message names only the place", () => {
    const repo = testRepository();
    const id = repo.commit({ "notes.md": `First line\nWrite to ${UNLISTED}\n` });
    const result = run("pii", repo.path);
    expect(result.passed).toBe(false);
    expect(result.lines).toEqual([`PII gate: notes.md, line 2, first in commit ${id}`]);
    expect(result.lines.join()).not.toContain(UNLISTED);
  });

  test("an address from the list fails even on a domain that may ship", () => {
    const repo = testRepository();
    repo.commit({ "notes.md": LISTED });
    expect(run("pii", repo.path).passed).toBe(false);
  });

  test("an address stays found after a later commit removes it", () => {
    const repo = testRepository();
    const id = repo.commit({ "notes.md": UNLISTED });
    repo.commit({ "other.md": "clean" }, { remove: ["notes.md"] });
    expect(run("pii", repo.path).lines).toEqual([
      `PII gate: notes.md, line 1, first in commit ${id}`,
    ]);
  });

  test("an address on another branch fails, and the gate names its commit", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "clean" });
    repo.git("switch", "--quiet", "--create", "side");
    const id = repo.commit({ "b.md": UNLISTED, [LISTED]: "clean" });
    repo.git("switch", "--quiet", "dev");
    expect(run("pii", repo.path).lines).toEqual([
      `PII gate: a file name in commit ${id}`,
      `PII gate: b.md, line 1, first in commit ${id}`,
    ]);
  });

  test("an address behind a control character in a file name, a commit message or a tag fails", () => {
    const repo = testRepository();
    const hidden = `a\u0001${UNLISTED}`;
    const id = repo.commit({ [hidden]: "clean" }, { message: hidden });
    repo.git("tag", "--annotate", "v0", "--message", hidden);
    repo.commit({ "a.md": "clean" });
    expect(run("pii", repo.path).lines).toEqual([
      `PII gate: a file name in commit ${id}`,
      `PII gate: the message of commit ${id}`,
      `PII gate: the tag at ${repo.git("rev-parse", "--short=7", "v0")}`,
    ]);
  });

  test("a listed name with an umlaut fails as a file name", () => {
    const repo = testRepository();
    const id = repo.commit({ "müller/straße.md": "clean" });
    expect(run("pii", repo.path, { storedList: listEntry("Müller Straße") }).lines).toEqual([
      `PII gate: a file name in commit ${id}`,
    ]);
  });

  test("an address of an author or a committer fails", () => {
    const repo = testRepository();
    const id = repo.commit({ "a.md": "clean" }, { authorEmail: UNLISTED, committerEmail: LISTED });
    expect(run("pii", repo.path).lines).toEqual([
      `PII gate: the author of commit ${id}`,
      `PII gate: the committer of commit ${id}`,
    ]);
  });

  test("an address in a commit message, file name, tag, note or branch name fails, and the gate prints no address", () => {
    const repo = testRepository();
    const files = { [UNLISTED]: "clean", [`${LISTED}.md`]: UNLISTED };
    const id = repo.commit(files, { message: `Ask ${UNLISTED}` });
    repo.git("tag", "--annotate", "v0", "--message", UNLISTED);
    repo.git("notes", "add", "--message", UNLISTED);
    repo.git("branch", `ask-${UNLISTED}`);
    const places = run("pii", repo.path).lines.join("\n");
    expect(places).toContain(`the message of commit ${id}`);
    expect(places).toContain(`a file name in commit ${id}`);
    expect(places).toContain(`a file, line 1, first in commit ${id}`);
    expect(places).toContain(`the tag at ${repo.git("rev-parse", "--short=7", "v0")}`);
    expect(places).toContain(`the name of the ref at ${id}`);
    expect(places).toMatch(/[0-9a-f]{40}, line 1, first in commit/);
    expect(places).not.toContain("@");
  });

  test("a file name stays found after a later commit changes it", () => {
    const repo = testRepository();
    const id = repo.commit({ "a.md": "clean", [UNLISTED]: "clean" });
    repo.commit({ [UNLISTED]: "still clean" });
    repo.commit({ "notes.md": "still clean" }, { remove: [UNLISTED] });
    expect(run("pii", repo.path).lines).toEqual([`PII gate: a file name in commit ${id}`]);
  });

  test("an address that only a merge commit adds fails, and the gate names that commit", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "clean" });
    repo.git("switch", "--quiet", "--create", "side");
    repo.commit({ "b.md": "clean" });
    repo.git("switch", "--quiet", "dev");
    repo.commit({ "c.md": "clean" });
    repo.git("merge", "--quiet", "--no-commit", "--no-ff", "side");
    const id = repo.commit({ "notes.md": UNLISTED });
    expect(run("pii", repo.path).lines).toEqual([
      `PII gate: notes.md, line 1, first in commit ${id}`,
    ]);
  });

  test("the gate names the commit that adds an address, even when its date is later than the merge", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "clean" });
    repo.git("switch", "--quiet", "--create", "side");
    const id = repo.commit({ "b.md": UNLISTED }, { date: "2099-01-01T00:00:00Z" });
    repo.git("switch", "--quiet", "dev");
    repo.commit({ "c.md": "clean" });
    repo.git("merge", "--quiet", "--no-ff", "--message", "Merge a branch", "side");
    expect(run("pii", repo.path).lines).toEqual([`PII gate: b.md, line 1, first in commit ${id}`]);
  });

  test("an address in the title or description of the pull request fails", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "clean" });
    const pullRequestPath = pullRequestFile(repo.path, `Ask ${UNLISTED}`, `Hi\n${LISTED}`);
    expect(run("pii", repo.path, { pullRequestPath }).lines).toEqual([
      "PII gate: the pull request title",
      "PII gate: the pull request description",
    ]);
  });

  test("a planted address passes in its own file and fails in the term gate's file", () => {
    const repo = testRepository();
    repo.commit({ "tests/gates/planted/pii-value-unlisted.txt": UNLISTED });
    expect(run("pii", repo.path).passed).toBe(true);
    repo.commit({ "tests/gates/planted/terms-value.txt": `${UNLISTED}\n` });
    expect(run("pii", repo.path).passed).toBe(false);
  });

  test("addresses that may ship pass", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "someone@example.com and noreply@github.com" });
    expect(run("pii", repo.path)).toEqual({
      passed: true,
      lines: ["PII gate: clean, read against the test list only."],
    });
  });

  test("the stored list adds its own values", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "Ring 555 0100" });
    expect(run("pii", repo.path).passed).toBe(true);
    expect(run("pii", repo.path, { storedList: listEntry("555-0100") }).passed).toBe(false);
  });
});

describe("Term gate", () => {
  test("a file with a listed term fails, and the message names the line and not the term", () => {
    const repo = testRepository();
    const camelCase = TERM.replace(/ (\w)/g, (_, letter: string) => letter.toUpperCase());
    const id = repo.commit({ "src/a.ts": `// one\nconst ${camelCase} = 1;\n` });
    const result = run("terms", repo.path);
    expect(result.lines).toEqual([`Term gate: src/a.ts, line 2, first in commit ${id}`]);
    expect(result.lines.join()).not.toContain(camelCase);
  });

  test("a pull request description with a listed term fails", () => {
    const repo = testRepository();
    repo.commit({ "a.md": "clean" });
    const pullRequestPath = pullRequestFile(repo.path, "Change files", `The ${TERM}`);
    expect(run("terms", repo.path, { pullRequestPath }).passed).toBe(false);
  });

  test("the gate reads only the text written here", () => {
    const repo = testRepository();
    repo.commit({ "tests/fixtures/feeds/provider.json": TERM });
    expect(run("terms", repo.path)).toMatchObject({ passed: true });
  });
});

describe("without the stored list", () => {
  test.each<GateName>(["pii", "terms"])(
    "the %s gate fails closed when the run needs it",
    (gate) => {
      const repo = testRepository();
      repo.commit({ "a.md": "clean" });
      expect(run(gate, repo.path, { needsStoredList: true })).toEqual({
        passed: false,
        lines: ["This check needs a maintainer run."],
      });
      expect(NEEDS_MAINTAINER).toBe("This check needs a maintainer run.");
    },
  );
});

interface Workflow {
  env?: Record<string, string>;
  jobs: Record<string, { steps: { run?: string; env?: Record<string, string> }[] }>;
}

/** What a gate's step gets from its workflow. */
function gateEnv(file: string, gate: GateName): Record<string, string> {
  const path = join(import.meta.dirname, "../../.github/workflows", file);
  const { env, jobs } = parse(readFileSync(path, "utf8")) as Workflow;
  const steps = Object.values(jobs).flatMap((job) => job.steps);
  const [step, ...others] = steps.filter((s) => s.run?.includes(`tools/bin/gate.ts ${gate}`));
  expect(others).toEqual([]);
  return { ...env, ...step?.env };
}

test.each(["gates.yml", "maintainer-gates.yml"])("the term gate in %s needs its list", (file) => {
  expect(gateEnv(file, "terms")).toMatchObject({ GATE_NEEDS_LIST: "true" });
});

test("the PII gate needs its list on a pull request from a fork", () => {
  expect(gateEnv("gates.yml", "pii")["GATE_NEEDS_LIST"]).toBe(
    "${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name != github.repository }}",
  );
  expect(gateEnv("maintainer-gates.yml", "pii")).not.toHaveProperty("GATE_NEEDS_LIST");
});

test("the command fails the build and prints the place", () => {
  const repo = testRepository();
  const id = repo.commit({ "notes.md": UNLISTED });
  const command = join(import.meta.dirname, "../../tools/bin/gate.ts");
  const result = spawnSync(process.execPath, [command, "pii", "--repo", repo.path], {
    encoding: "utf8",
    env: { PATH: process.env["PATH"] ?? "" },
  });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe(`PII gate: notes.md, line 1, first in commit ${id}\n`);
});
