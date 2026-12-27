/** Checks a deployed site: node tools/bin/smoke-test.ts https://status.example.com */
import { chromium } from "playwright-core";
import { smokeTest } from "../smoke-test.ts";

const site = URL.parse(process.argv[2] ?? "");
if (!site?.protocol.startsWith("http")) {
  throw new Error("Name the address of a site, such as https://status.example.com.");
}
const browser = await chromium.launch({ channel: "chrome" });
const { passed, lines } = await smokeTest(site.origin, browser);
await browser.close();
for (const line of lines) console.log(line);
process.exitCode = passed ? 0 : 1;
