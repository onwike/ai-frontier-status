import { missingProtection } from "../protection/compare.ts";
import { expectedProtection, githubApi, reportedProtection } from "../protection/github.ts";

const repository = process.env["GITHUB_REPOSITORY"];
if (repository === undefined) throw new Error("Set GITHUB_REPOSITORY to owner/name.");

const reported = await reportedProtection(repository, githubApi(process.env["GH_TOKEN"]));
const gaps = missingProtection(expectedProtection(), reported);
for (const gap of gaps) console.log(gap);
if (gaps.length === 0) console.log("GitHub reports every ruleset and environment rule in place.");
process.exitCode = gaps.length === 0 ? 0 : 1;
