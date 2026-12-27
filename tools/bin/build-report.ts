import { mkdir, readFile, writeFile } from "node:fs/promises";
import { buildReport, type Results } from "../build-report.ts";

const [folder = "."] = process.argv.slice(2);
const {
  GITHUB_REPOSITORY = "",
  GITHUB_RUN_ID = "",
  GITHUB_SERVER_URL = "",
  GITHUB_SHA = "",
} = process.env;
const read = async (name: string): Promise<unknown> =>
  JSON.parse(await readFile(`${folder}/${name}.json`, "utf8"));

const results = {
  tests: await read("tests"),
  coverage: await read("coverage-summary"),
  speed: await read("speed"),
  checks: await read("checks"),
} as Results;
const report = buildReport(results, {
  commit: GITHUB_SHA,
  run: `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`,
  now: new Date(),
});
await mkdir("dist", { recursive: true });
await writeFile("dist/build.json", JSON.stringify(report));
