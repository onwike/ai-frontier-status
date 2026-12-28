import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ruleChanges, RULES } from "../tools/rule-changes.ts";
import { testRepository } from "./gates/repository.ts";

type Change = [message: string, files: Record<string, string>];

const ADDRESS = "https://github.com/onwike/ai-frontier-status";
const rule = (...lines: string[]) => ({ "src/domain/state.ts": `${lines.join("\n")}\n` });
const tested = (text: string) => ({ "tests/domain/state.test.ts": text });

/** A repository with a rule of two lines, and a way to merge pull requests into it. */
function repository() {
  const { path, git, commit } = testRepository();
  commit(rule("one", "two"), { message: "Start with a rule" });
  let count = 0;
  /** Merges a pull request, and gives back what its last two commits should come to. */
  const merge = (...changes: Change[]) => {
    count += 1;
    const [number, branch] = [String(count), `topic/${String(count)}`];
    git("switch", "--quiet", "--create", branch);
    const ids = changes.map(([message, files]) => {
      commit(files, { message });
      return git("rev-parse", "HEAD");
    });
    git("switch", "--quiet", "dev");
    const message = `Merge pull request #${number} from onwike/${branch}\n\nChange ${number}`;
    git("merge", "--quiet", "--no-ff", "--message", message, branch);
    const [tests = "", code = ""] = ids.slice(-2);
    return {
      title: changes.at(-1)?.[0],
      pullRequest: `${ADDRESS}/pull/${number}`,
      tests: `${ADDRESS}/commit/${tests}`,
      code: `${ADDRESS}/commit/${code}`,
    };
  };
  return { path, git, merge };
}

const THIRD: Change = ["Add a third line", rule("one", "two", "three")];
const FOURTH: Change = ["Add a fourth line", rule("one", "two", "three", "four")];

describe("the changes of the status rules", () => {
  test("each have the commit of their failing test and the one of their code, the newest first", () => {
    const { path, merge } = repository();
    const first = merge(["Test the third line", tested("three")], THIRD);
    const second = merge(
      ["Save answers for the tests", { "tests/fixtures/answer.json": "{}" }],
      ["Add failing tests for the first line", { ...tested("one"), ...FOURTH[1] }],
      ["Keep the first line alone", rule("one")],
    );
    expect(ruleChanges(path, ADDRESS)).toEqual([second, first]);
  });

  test("take in tests that also change what isn't a rule of the states", () => {
    const { path, merge } = repository();
    const board = (text: string) => ({ "src/domain/board.ts": text });
    merge(["Add a board", board("one\n")]);
    const change = merge(["Test the third line", { ...tested("three"), ...board("two\n") }], THIRD);
    expect(ruleChanges(path, ADDRESS)).toEqual([change]);
  });

  test("are the same once a release has brought them along", () => {
    const { path, git, merge } = repository();
    const change = merge(["Test the third line", tested("three")], THIRD);
    git("switch", "--quiet", "--create", "main", "dev^1");
    const message = "Merge pull request #2 from onwike/dev\n\nRelease the rule";
    git("merge", "--quiet", "--no-ff", "--message", message, "dev");
    expect(ruleChanges(path, ADDRESS)).toEqual([change]);
  });

  test.each<[string, ...Change[]]>([
    ["a single commit", ["Add a third line", { ...tested("three"), ...THIRD[1] }]],
    ["no rule", ["Test a page", tested("a page")], ["Add a page", { "src/pages/page.ts": "" }]],
    [
      "a rule of something else than the states",
      ["Test the monthly limit", { "tests/domain/spending.test.ts": "" }],
      ["Stop at the monthly limit", { "src/domain/spending.ts": "" }],
    ],
    ["no tests", THIRD, FOURTH],
    ["code before its tests", THIRD, ["Test the fourth line", tested("four")], FOURTH],
    [
      "tests that change a rule themselves",
      ["Test the first line alone", { ...tested("one"), ...rule("one") }],
      ["Add another line", rule("one", "three")],
    ],
    [
      "tests that remove a line from one rule and add one to another",
      [
        "Test the first line alone",
        { ...tested("one"), ...rule("one"), "src/domain/official.ts": "one\n" },
      ],
      ["Add another line", rule("one", "three")],
    ],
    [
      "tests alone",
      ["Test the third line", tested("three")],
      ["Test the fourth line", { ...tested("four"), ...rule("one", "two", "") }],
    ],
  ])("leave out a pull request with %s", (_, ...changes) => {
    const { path, merge } = repository();
    merge(...changes);
    expect(ruleChanges(path, ADDRESS)).toEqual([]);
  });

  test("come from seven files", () => {
    expect(RULES.filter((path) => existsSync(path))).toHaveLength(7);
  });

  test("are none before the first pull request", () => {
    expect(ruleChanges(repository().path, ADDRESS)).toEqual([]);
  });
});
