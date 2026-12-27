import { describe, expect, test } from "vitest";
import { chart } from "../../src/looks/chart/look.ts";
import { pageAt } from "../../src/site/pages.ts";
import { READER } from "../pages/sample.ts";
import { dataFor, scenarios } from "../pages/scenarios.ts";
import { compact, expectWholeMarkup, wordsOf } from "./markup.ts";

const PATHS = [
  "/providers",
  "/openai",
  "/deepseek",
  "/meta",
  "/google/gemini-api",
  "/openai/dots",
  "/meta/muse",
  "/platforms/cloudflare",
  "/platforms/workos",
  "/nowhere",
];

function draw(path: string, scenario: string): string {
  const url = new URL(path, "https://status.example.com");
  return compact(pageAt(url, dataFor(scenario), READER).draw(chart).text);
}
const wordsAt = (path: string, scenario: string) => wordsOf(draw(path, scenario));

describe.each(Object.keys(scenarios))("with the data of %s", (scenario) => {
  test.each(PATHS)("%s is whole markup that doesn't name the look", (path) => {
    const page = draw(path, scenario);
    expectWholeMarkup(page);
    expect(page).not.toMatch(/orbit|chart(?!-)(?!s?")/i);
  });
});

test("the list has the approved lines", () => {
  const words = wordsAt("/providers", "cascade");
  for (const line of [
    "Catalog Providers 8 providers and 19 products, each with its own status and dependencies.",
    "OA OpenAI Degraded 3 products Details",
    "API Developer platform Depends on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare Operational At risk",
    "DeepSeek Chat Consumer app Own infrastructure Operational",
  ]) {
    expect(words).toContain(line);
  }
});

test("the page of a provider has the approved lines", () => {
  const words = wordsAt("/openai", "cascade");
  for (const line of [
    "Providers / OpenAI Provider · last poll 41 s ago OpenAI",
    "Conversations reports degraded performance. 28 of 29 components report normal operation.",
    "API and dots are at risk while Cloudflare and ChatGPT report degraded performance.",
    "Changed 1:15 PM today",
    "Official availability, 30 days Dec 17 Incidents on Dec 17.",
    "ChatGPT Degraded Consumer app Probe: reachable, 170 ms nominal Components Conversations Degraded",
    "9 more Operational",
    "Official status page Primary",
    "Probe, every 5 minutes Secondary API UP Reachability",
    "Reachability: the public endpoint answers normally.",
    "Last 30 days Incidents Degraded performance ChatGPT · Dec 17, 1:15 PM · Ongoing, 16 min",
    "Platforms Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
  ]) {
    expect(words).toContain(line);
  }
});

test("the state of the last days shows without its colour too", () => {
  const page = draw("/openai", "cascade");
  const marks = [...page.matchAll(/<rect class="(\w+)" x="[\d.]+" y="(\d+)"/g)];
  const heights = new Map(marks.map(([, state = "", top]) => [state, top]));
  expect(Object.fromEntries(heights)).toEqual({ operational: "16", degraded: "0" });
  expect(page).toContain('fill="url(#hatch-degraded)"');
});

test("the result that applies is the first one in view", () => {
  const first = (scenario: string) =>
    /aria-selected="true"[^>]*data-first[^>]*> ?(\w+)/.exec(draw("/cohere/command", scenario))?.[1];
  expect([first("quiet"), first("limited")]).toEqual(["Reachability", "Down"]);
});

test("wires lead to what a page depends on, and stand out where there's trouble", () => {
  const page = draw("/platforms/cloudflare", "cascade");
  expect(page.match(/<path class="wire troubled"/g)).toHaveLength(3);
  expect(page.match(/<path class="wire ?"/g)).toHaveLength(1);
});
