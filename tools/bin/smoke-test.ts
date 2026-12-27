/** Checks a deployed site: node tools/bin/smoke-test.ts https://status.example.com */
import { chromium } from "playwright-core";
import { smokeTest } from "../smoke-test.ts";

const { origin } = new URL(process.argv[2] ?? "");
const browser = await chromium.launch({ channel: "chrome" });
const { passed, lines } = await smokeTest(origin, browser);
await browser.close();
for (const line of lines) console.log(line);
process.exitCode = passed ? 0 : 1;
