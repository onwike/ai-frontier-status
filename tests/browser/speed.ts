/** Measures one page of each kind with Lighthouse, in every look, and fails when one misses a budget. */
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import budgets from "../../config/budgets.json" with { type: "json" };
import { LOOKS } from "../../src/looks/looks.ts";
import { misses, type Report } from "../../tools/budgets.ts";
import { buildSite } from "../../tools/build-site.ts";
import { dataFor } from "../pages/scenarios.ts";
import { serveSite } from "./server.ts";

const PATHS = [
  "/",
  "/providers",
  "/openai",
  "/openai/api",
  "/platforms/cloudflare",
  "/data",
  "/about",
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

/** A recording can break off by chance, so a page that gave no report gets a second try. */
async function measure(url: string, tries = 2): Promise<Report> {
  try {
    const { stdout } = await promisify(execFile)(LIGHTHOUSE, [url, ...OPTIONS], {
      maxBuffer: MOST_BYTES,
    });
    return JSON.parse(stdout) as Report;
  } catch (error) {
    if (tries === 1) throw error;
    return measure(url, tries - 1);
  }
}

async function measureLook(look: string, folder: string): Promise<number> {
  const data = dataFor("cascade", new Date());
  const { url, close } = await serveSite(folder, { data, settings: { look } });
  let count = 0;
  for (const path of PATHS) {
    const missed = misses(await measure(`${url}${path}`), look);
    count += missed.length;
    console.log(`${look} ${path}: ${missed.length === 0 ? "within budget" : missed.join(", ")}`);
  }
  close();
  return count;
}

const folder = await mkdtemp(join(tmpdir(), "site-"));
await buildSite(folder);
const counts = await Promise.all(Object.keys(LOOKS).map((look) => measureLook(look, folder)));
await rm(folder, { recursive: true, force: true });
if (counts.some((count) => count > 0)) process.exitCode = 1;
