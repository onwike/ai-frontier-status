import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { recordAt } from "../../src/pages/engineering-data.ts";
import { reasonToWait } from "../error-budget.ts";

const { values } = parseArgs({ options: { "pull-request": { type: "string", default: "" } } });
const { pull_request: pull } = JSON.parse(await readFile(values["pull-request"], "utf8")) as {
  pull_request: { labels: { name: string }[] };
};
const labels = pull.labels.map(({ name }) => name);

const readFigures = async (): Promise<unknown> => {
  const { href } = new URL(recordAt("reliability"), process.env["SITE_ORIGIN"]);
  const response = await fetch(href);
  if (!response.ok) throw new Error(`${href} answers ${String(response.status)}.`);
  return response.json();
};
const reason = await reasonToWait(labels, readFigures, new Date());
if (reason !== null) {
  console.log(reason);
  process.exitCode = 1;
}
