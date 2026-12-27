import { describe, expect, test } from "vitest";
import { noRecords, type records } from "../pages/records.ts";
import { scenarios } from "../pages/scenarios.ts";
import { BOTH, count, drawn } from "./drawn.ts";
import { expectWholeMarkup, wordsOf } from "./markup.ts";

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
  "/engineering",
  "/data",
  "/about",
  "/nowhere",
];

describe.each(BOTH)("in the look %s", (look) => {
  const wordsAt = (path: string, scenario: string) => wordsOf(drawn(look, path, scenario));

  describe.each(Object.keys(scenarios))("with the data of %s", (scenario) => {
    test.each(PATHS)("%s is whole markup that doesn't name the look", (path) => {
      const page = drawn(look, path, scenario);
      expectWholeMarkup(page);
      const tags = page.match(/<[^>]+>/g)?.join("");
      expect(tags).not.toMatch(/orbit|chart(?!-)(?!s?")/i);
    });
  });

  test("the list has the approved lines", () => {
    const words = wordsAt("/providers", "cascade");
    for (const line of [
      "Catalog Providers 8 providers and 19 products, each with its own status and dependencies.",
      "OA OpenAI Degraded 3 products",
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
      "Official availability, 30 days",
      "Incidents on Dec 17.",
      "ChatGPT Degraded Consumer app Probe: reachable, 170 ms nominal Components Conversations Degraded",
      "9 more Operational",
      "Official status page Primary",
      "Probe, every 5 minutes Secondary API UP Reachability",
      "Reachability: the public endpoint answers normally.",
      "Last 30 days Incidents Elevated errors on ChatGPT ChatGPT · Dec 17, 1:15 PM · Ongoing, 16 min",
      "1:14 PM Investigating elevated error rates on ChatGPT.",
      "Platforms Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("the engineering page has the approved lines", () => {
    const words = wordsAt("/engineering", "quiet");
    for (const line of [
      "Engineering This page tracks this site’s reliability, tests, architecture and cost.",
      "How a status reaches this page. 01 Sources Official status pages 8 providers, 6 platforms 1:30 PM · succeeded",
      "Selected Poller A scheduled Worker reads every feed, runs the probes, applies the status rules and writes the result. Readings older than 15 minutes turn Unknown.",
      "Status rules Data handling document",
      "Stale readings turn Unknown. Any reading older than 15 minutes shows as Unknown.",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("a new board has no data yet, and one without records shows how it works", () => {
    const wordsWith = (recorded: ReturnType<typeof records> | null) =>
      wordsOf(drawn(look, "/engineering", "quiet", recorded));
    expect(wordsWith(noRecords())).toContain("Poller Every 5 minutes No data Selected");
    const without = wordsWith(null);
    expect(without).not.toContain("No data");
    expect(without).toContain("Poller Every 5 minutes Selected Poller A scheduled Worker");
  });

  test("the page about the data has the approved lines", () => {
    const words = wordsAt("/data", "quiet");
    for (const line of [
      "Document Data handling The sources and rules behind every state here. Sources Status rules",
      "Azure One shared feed for all services. Cloudflare Edge and network. AWS Per-region feed.",
      "Any reading older than 15 minutes shows as Unknown. When a status page",
      "Availability leaves out time without a reading.",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("the page about the board has the approved lines", () => {
    const words = wordsAt("/about", "quiet");
    for (const line of [
      "About One view of every frontier AI provider, and the platforms beneath them.",
      "I’m Jane Doe, and I build and run this board. GitHub Source",
      "About me I’ve kept services running for ten years. The problem Each frontier AI provider",
      "Stack Cloudflare Workers D1 R2 KV Workers AI Resend healthchecks.io GitHub Actions",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("the result that applies is the first one in view", () => {
    const first = (scenario: string) =>
      /aria-selected="true"[^>]*data-first[^>]*> ?(\w+)/.exec(
        drawn(look, "/cohere/command", scenario),
      )?.[1];
    expect([first("quiet"), first("limited")]).toEqual(["Reachability", "Down"]);
  });

  test("wires lead to what a page depends on, and stand out where there's trouble", () => {
    const page = drawn(look, "/platforms/cloudflare", "cascade");
    expect(count(page, /<path class="wire troubled"/g)).toBe(3);
    expect(count(page, /<path class="wire ?"/g)).toBe(1);
  });
});
