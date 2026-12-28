import type { RuleChange } from "../src/pages/engineering-data.ts";
import { commits, git } from "./gates/git.ts";

/** The files with the rules of the states, the probes, the cascades, the availability and the reliability. */
export const RULES = [
  "state",
  "official",
  "freshness",
  "probes",
  "cascade",
  "availability",
  "reliability",
].map((name) => `src/domain/${name}.ts`);

interface Step {
  id: string;
  title: string;
  isTest: boolean;
  /** How many lines the commit adds to each file of the rules, and removes from it. */
  change: string;
}

/** The commits of a pull request that hold tests or change the rules, the earliest first. */
const stepsOf = (repo: string, merge: string): Step[] =>
  commits(repo, ["--first-parent", "--no-merges", "--reverse", `${merge}^1..${merge}^2`])
    .map(({ id, message }) => ({
      id,
      title: message.split("\n", 1).join(""),
      isTest: /^(Test|Add failing tests)\b/.test(message),
      change: git(repo, ["show", "--format=", "--numstat", id, "--", ...RULES]).toString(),
    }))
    .filter(({ isTest, change }) => isTest || change !== "");

/** The pull requests that test a change of the status rules before they make it, the newest first. */
export const ruleChanges = (repo: string, address: string): RuleChange[] =>
  commits(repo, ["--merges", "HEAD"]).flatMap(({ id, message }) => {
    const [, number] = /^Merge pull request #(\d+) /.exec(message) ?? [];
    if (number === undefined) return [];
    const [tests, code] = stepsOf(repo, id);
    if (!tests?.isTest || !code || code.isTest) return [];
    // The commit with the tests may add to the rules, but removes nothing from them.
    if (/^\d+\t[1-9]/m.test(tests.change)) return [];
    return {
      title: code.title,
      pullRequest: `${address}/pull/${number}`,
      tests: `${address}/commit/${tests.id}`,
      code: `${address}/commit/${code.id}`,
    };
  });
