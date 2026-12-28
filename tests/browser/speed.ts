/**
 * Weighs every page in every look, and measures one of each kind with Lighthouse. Fails when a page
 * misses a budget.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { chromium, type Page } from "playwright-core";
import budgets from "../../config/budgets.json" with { type: "json" };
import { LOOKS } from "../../src/looks/looks.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { misses, overweight, scoresOf, type Report } from "../../tools/budgets.ts";
import { buildSite } from "../../tools/build-site.ts";
import { build, records, spending } from "../pages/records.ts";
import { READER } from "../pages/sample.ts";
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
  "/privacy",
];
/** What Lighthouse opens in each theme: one page of each kind by day, and one of each layout by night. */
const RUNS = [
  ["day", PATHS],
  ["night", ["/", "/openai", "/engineering", "/data"]],
] as const;
/** Have Chrome take the reader's system for a light or a dark one. */
const THEMES = {
  day: "--blink-settings=preferredColorScheme=1",
  night: "--blink-settings=preferredColorScheme=0",
};
const LIGHTHOUSE = join(import.meta.dirname, "../../node_modules/.bin/lighthouse");
const OPTIONS = [
  "--output=json",
  "--quiet",
  "--no-enable-error-reporting",
  `--only-categories=${Object.keys(budgets.scores).join(",")}`,
];
/** A report takes a few megabytes. */
const MOST_BYTES = 64 * 1024 ** 2;

/** What a browser counts for the head of an answer. */
const HEAD_BYTES = 300;

/** The scores vary from run to run, so a page fails when it misses its budget this many times in a row. */
const TRIES = 5;

/** The scores of each page in its last recording, by day and by night, for the report of the build. */
const scores: Record<string, Record<string, number>> = {};

/** What a page loads, in bytes. A file that Chrome still has from another page counts as well. */
async function weigh(page: Page, url: string): Promise<number> {
  if (!(await page.goto(url))?.ok()) return Infinity;
  const sizes = await page.evaluate(async () => {
    await document.fonts.ready;
    const files = ["navigation", "resource"].flatMap((type) => performance.getEntriesByType(type));
    return (files as PerformanceResourceTiming[]).map(({ encodedBodySize }) => encodedBodySize);
  });
  return sizes.reduce((sum, size) => sum + size + HEAD_BYTES, 0);
}

async function measure(url: string, theme: keyof typeof THEMES): Promise<Report> {
  const flags = `--chrome-flags=--headless=new ${THEMES[theme]}`;
  const { stdout } = await promisify(execFile)(LIGHTHOUSE, [url, flags, ...OPTIONS], {
    maxBuffer: MOST_BYTES,
    env: { ...process.env, TZ: READER.zone },
  });
  const report = JSON.parse(stdout) as Report;
  const found = Object.entries(scoresOf(report));
  const named = Object.fromEntries(found.map(([name, score]) => [`${name} by ${theme}`, score]));
  scores[url] = { ...scores[url], ...named };
  return report;
}

async function missedBy(url: string, look: string, theme: keyof typeof THEMES): Promise<string[]> {
  let missed: string[] = [];
  for (let tries = 0; tries < TRIES; tries += 1) {
    missed = await measure(url, theme).then(
      (report) => misses(report, look),
      (error: unknown) => [String(error)],
    );
    if (missed.length === 0) break;
  }
  return missed;
}

/** Says how a page did, and has the run fail when it missed a budget. */
function tell(page: string, missed: readonly string[]): void {
  console.log(`${page}: ${missed.length === 0 ? "within budget" : missed.join(", ")}`);
  if (missed.length > 0) process.exitCode = 1;
}

const folder = await mkdtemp(join(tmpdir(), "site-"));
await buildSite(folder);
const browser = await chromium.launch({ channel: "chrome", args: [THEMES.night] });
const page = await browser.newPage({ colorScheme: null, timezoneId: READER.zone });
if (!(await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches))) {
  throw new Error("Chrome shows its light theme at night.");
}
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
  for (const path of pathsOf(SEED_CATALOG)) {
    tell(`the weight of ${look} ${path}`, overweight(await weigh(page, `${url}${path}`), look));
  }
  for (const [theme, paths] of RUNS) {
    for (const path of paths) {
      tell(`${look} ${path} by ${theme}`, await missedBy(`${url}${path}`, look, theme));
    }
  }
  close();
}
await browser.close();
await rm(folder, { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await writeFile("dist/speed.json", JSON.stringify(scores));
