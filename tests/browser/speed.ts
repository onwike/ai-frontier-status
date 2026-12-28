/** Measures one page of each kind with Lighthouse, in every look, and fails when one misses a budget. */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import budgets from "../../config/budgets.json" with { type: "json" };
import { LOOKS } from "../../src/looks/looks.ts";
import { misses, scoresOf, type Report } from "../../tools/budgets.ts";
import { buildSite } from "../../tools/build-site.ts";
import { build, records, spending } from "../pages/records.ts";
import { dataFor } from "../pages/scenarios.ts";
import { serveSite } from "./server.ts";

const PATHS = [
  "/",
  "/providers",
  "/openai",
  "/openai/api",
  "/platforms/cloudflare",
  "/engineering",
  "/data",
  "/about",
  "/contact",
];
const LIGHTHOUSE = join(import.meta.dirname, "../../node_modules/.bin/lighthouse");
const OPTIONS = [
  "--output=json",
  "--quiet",
  "--no-enable-error-reporting",
  "--chrome-flags=--headless=new",
  `--only-categories=${Object.keys(budgets.scores).join(",")}`,
];
/** A report takes a few megabytes. */
const MOST_BYTES = 64 * 1024 ** 2;

/** The scores vary from run to run, so a page fails when it misses its budget this many times in a row. */
const TRIES = 3;

/** The scores of each page in its last recording, for the report of the build. */
const scores: Record<string, Record<string, number>> = {};

async function measure(url: string): Promise<Report> {
  const { stdout } = await promisify(execFile)(LIGHTHOUSE, [url, ...OPTIONS], {
    maxBuffer: MOST_BYTES,
  });
  const report = JSON.parse(stdout) as Report;
  scores[url] = scoresOf(report);
  return report;
}

async function missedBy(url: string, look: string): Promise<string[]> {
  let missed: string[] = [];
  for (let tries = 0; tries < TRIES; tries += 1) {
    missed = await measure(url).then(
      (report) => misses(report, look),
      (error: unknown) => [String(error)],
    );
    if (missed.length === 0) break;
  }
  return missed;
}

const folder = await mkdtemp(join(tmpdir(), "site-"));
await buildSite(folder);
for (const look of Object.keys(LOOKS)) {
  const now = new Date();
  const content = {
    data: dataFor("cascade", now),
    records: records(now),
    build: build(),
    spending: spending(now),
    settings: { look },
  };
  const { url, close } = await serveSite(folder, content);
  for (const path of PATHS) {
    const missed = await missedBy(`${url}${path}`, look);
    console.log(`${look} ${path}: ${missed.length === 0 ? "within budget" : missed.join(", ")}`);
    if (missed.length > 0) process.exitCode = 1;
  }
  close();
}
await rm(folder, { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await writeFile("dist/speed.json", JSON.stringify(scores));
