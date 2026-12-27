import { parseArgs } from "node:util";
import { runGate } from "../gates/gate.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { repo: { type: "string", default: "." }, "pull-request": { type: "string" } },
});
const [gate] = positionals;
if (gate !== "pii" && gate !== "terms") throw new Error("Name a gate: pii or terms.");

const result = runGate({
  gate,
  repo: values.repo,
  pullRequestPath: values["pull-request"],
  storedList: process.env["GATE_LIST"] ?? "",
  needsStoredList: process.env["GATE_NEEDS_LIST"] === "true",
});
for (const line of result.lines) console.log(line);
process.exitCode = result.passed ? 0 : 1;
