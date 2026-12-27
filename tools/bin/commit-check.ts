import { parseArgs } from "node:util";
import { runCommitCheck } from "../gates/commit-check.ts";

const { values } = parseArgs({
  options: { repo: { type: "string", default: "." }, "pull-request": { type: "string" } },
});
const problems = runCommitCheck(values.repo, values["pull-request"]);
for (const problem of problems) console.log(problem);
if (problems.length === 0) console.log("Commit check: clean.");
process.exitCode = problems.length === 0 ? 0 : 1;
