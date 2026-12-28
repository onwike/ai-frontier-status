import { describe, expect, test } from "vitest";
import type { Records, Reliability } from "../../src/pages/engineering-data.ts";
import { noRecords, records, spending } from "../pages/records.ts";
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
  "/contact",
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
      "Incident on Dec 17.",
      "ChatGPT Degraded Consumer app Probe: reachable, 170 ms nominal Components Conversations Degraded",
      "9 more Operational",
      "Official status page Primary",
      "Probe, every 5 minutes Secondary API UP Reachability",
      "Reachability: the public endpoint answers normally.",
      "Last 30 days Incidents Elevated errors on ChatGPT ChatGPT · Dec 17, 1:15 PM · Ongoing, 16 min",
      "Official status page 1:14 PM Investigating elevated error rates on ChatGPT.",
      "Platforms Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("the engineering page has the approved lines", () => {
    const words = wordsAt("/engineering", "quiet");
    for (const line of [
      "Engineering This page tracks this site’s reliability, tests, architecture and cost.",
      "polls on time, 30 days 99.6% polls run 8,638 typical poll 1.8 s missed polls 2",
      "Poll reliability, last 30 days. Target: 99.5% of polls on time",
      "Poll timing by hour On time Late Missed",
      "Alarms, last 30 days Alarm Raised Cleared Stale source Google Cloud Dec 17, 12:52 PM Not yet Overdue job Summarizer Dec 4, 4:17 AM Dec 4, 4:27 AM",
      "Error budget, last 30 days 28 of 43 used, counting missed polls A 99.5% target allows 43 late polls a month. Past that limit, feature work stops until reliability recovers.",
      "All release code must clear these five gates. UT Unit 1,103 passed IT Workers 212 passed E2E Browser 94 passed A11Y Accessibility 0 issues LH Lighthouse 97 to 100 GO Deploy Live",
      "Check Result What it proves Unit tests 1,103 passed Test-driven development: every status rule starts as a failing test.",
      "Worker integration tests 212 passed Crons, storage and email pass their tests in a Workers runtime.",
      "Browser tests 94 passed Every page renders correctly on desktop and mobile.",
      "Accessibility scan 0 issues axe finds no WCAG 2.2 AA violations on any page.",
      "Lighthouse 97 to 100 Scores below the set budgets fail the build.",
      "How a status reaches this page. 01 Sources Official status pages 8 providers, 6 platforms 1:30 PM · succeeded",
      "Selected Poller A scheduled Worker reads every feed, runs the probes, applies the status rules and writes the result. Readings older than 15 minutes turn Unknown.",
      "Status rules Data handling document",
      "Stale readings turn Unknown. Any reading older than 15 minutes shows as Unknown.",
      "Accuracy, last 30 days. Probe agreement with official status 99.96% Cascades flagged 3 Cascades the platform confirmed 1 Probe disagreements raised 3",
      "Started Platform Providers Platform confirmed Dec 17, 1:10 PM Cloudflare OpenAI, SpaceXSI and Perplexity Yes",
      "Cost Center: this month’s spend. Spent this month $4.27 AI tokens used today. 48,210",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("each result of a gate leads to the report of the build", () => {
    const links = /<a class="figure" href="\/engineering\/build\.json">/g;
    expect(count(drawn(look, "/engineering"), links)).toBe(2 * 5);
  });

  test("the timing of the polls is one picture, with its hours of trouble in a table", () => {
    const pictures = (recorded = records()) =>
      drawn(look, "/engineering", "quiet", recorded).match(
        /<svg role="img" aria-label="Poll timing[^]*?<\/svg>/g,
      );
    const [picture = "", ...others] = pictures() ?? [];
    expect(others).toEqual([]);
    expect(picture).toContain('viewBox="0 0 310 240"');
    // A late or a missed poll also has its pattern, for whoever can't tell the colours apart.
    expect(count(picture, /<path/g)).toBe(5);
    expect(count(picture, /M\d/g)).toBe(709 + 2 * 11 + 2 * 1);
    expect(wordsAt("/engineering", "quiet")).toContain(
      "Show as a table Time Poll timing by hour Nov 21, 2:00 AM 2 late, 0 missed",
    );
    const { reliability, ...rest } = records();
    const calm = pictures({ ...rest, reliability: { ...reliability, hours: [] } });
    expect(count(calm?.[0] ?? "", /<path/g)).toBe(1);
  });

  test("a calm month has no alarms, and an alarm about something unknown has its kind alone", () => {
    const { reliability, ...rest } = records();
    const wordsWith = (alarms: Reliability["alarms"]) =>
      wordsOf(
        drawn(look, "/engineering", "quiet", {
          ...rest,
          reliability: { ...reliability, alarms },
        }),
      );
    expect(wordsWith([])).toContain("Alarms, last 30 days No alarms.");
    const [alarm] = reliability.alarms;
    const unknown = alarm && { ...alarm, subject: "https://status.example.com/" };
    expect(wordsWith(unknown ? [unknown] : [])).toContain("Cleared Stale source Dec 17, 12:52 PM");
  });

  test("the cost has the last tab", () => {
    const tabs = drawn(look, "/engineering").matchAll(
      / role="tab"[^>]*><span[^>]*>\d+<\/span>([^<]+)</g,
    );
    expect(Array.from(tabs, ([, name]) => name?.trim()).at(-1)).toBe("Cost Center");
  });

  test.each([
    ["$4.27 AI tokens used today. 48,210", { spending: spending() }, 2],
    [
      "No data AI tokens used today. 48,210",
      { spending: { ...spending(), spentDollars: null } },
      1,
    ],
    ["No data AI tokens used today. No data", {}, 0],
  ])("each figure of the cost leads to its record: %s", (figures, recorded, links) => {
    const page = drawn(look, "/engineering", "quiet", recorded);
    expect(wordsOf(page)).toContain(`Spent this month ${figures}`);
    expect(count(page, /<a class="figure" href="\/engineering\/spending\.json">/g)).toBe(links);
  });

  test("a new board has no data yet, and one without records shows how it works", () => {
    const wordsWith = (recorded: Partial<Records>) =>
      wordsOf(drawn(look, "/engineering", "quiet", recorded));
    const before = wordsWith(noRecords());
    expect(before).toContain("polls on time, 30 days No data polls run 0 typical poll No data");
    expect(before).toContain(
      "Poll timing by hour No data Error budget, last 30 days No data A 99.5%",
    );
    expect(before).toContain("Alarms, last 30 days No data");
    expect(before).toContain("Poller Every 5 minutes No data Selected");
    const without = wordsWith({});
    expect(without).not.toMatch(/polls run|Poll reliability|Accuracy|gates/);
    expect(count(without, /No data/g)).toBe(2);
    expect(without).toContain("Poller Every 5 minutes Selected Poller A scheduled Worker");
    expect(without).toContain("Status rules Data handling document");
  });

  test("the probe's way goes round a corner in one look, and in a curve in the other", () => {
    const probe = /<g class="way-probe"><path class="dashed" d="([^"]+)"\s*\/>(<path)?/;
    const [, line, arrow] = probe.exec(drawn(look, "/engineering")) ?? [];
    const own = { chart: ["M210 122H400V82", "<path"], orbit: ["M210 122C300 122 300 70 370 64"] };
    expect([line, arrow].filter(Boolean)).toEqual(own[look as keyof typeof own]);
  });

  test("the page about the data has the approved lines", () => {
    const words = wordsAt("/data", "quiet");
    for (const line of [
      "Document Data handling The sources and rules behind every state here. Sources Status rules",
      "Azure One shared feed for all services. Cloudflare Edge and network. AWS Per-region feed.",
      "OpenAI status.openai.com Source Incident feed Anthropic status.claude.com Source Incident",
      "OpenAI / dots Depends on ChatGPT. Source Anthropic / Claude API Depends on Cloudflare,",
      "Any reading older than 15 minutes shows as Unknown. When a status page",
      "Availability leaves out time without a reading.",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("links of the data page that share a name lead to the same place", () => {
    const link = /<a class="name" href="([^"]*)"\s*(?:aria-label="([^"]*)")?\s*>([^<]*)</g;
    const links = [...drawn(look, "/data", "quiet").matchAll(link)].map(
      ([, href, label, text]) => [label ?? text, href] as const,
    );
    const targets = new Map(links);
    expect(targets.get("Source, status.openai.com")).toBe("https://openai.com/");
    const aws = "health.aws.amazon.com/health/status";
    expect(targets.get(aws)).toBe(`https://${aws}`);
    for (const [name, href] of links) expect([name, targets.get(name)]).toEqual([name, href]);
  });

  test("the page about the board has the approved lines", () => {
    const words = wordsAt("/about", "quiet");
    for (const line of [
      "About One view of every frontier AI provider, and the platforms beneath them.",
      "I’m Jane Doe, and I build and run this board. GitHub Source Contact",
      "About me I’ve kept services running for ten years. The problem Each frontier AI provider",
      "Stack Cloudflare Workers D1 R2 KV Workers AI Resend healthchecks.io GitHub Actions",
    ]) {
      expect(words).toContain(line);
    }
  });

  test("the page about contact has the approved lines", () => {
    const words = wordsAt("/contact", "quiet");
    expect(words).toContain(
      "Contact Send a message and watch it arrive. Messages run on the same pipeline as the site’s alarms.",
    );
  });

  test("a limited endpoint shows its result without a figure", () => {
    const page = drawn(look, "/openai/api", "limited");
    expect(wordsOf(page)).toContain(
      "Probe, every 5 minutes Secondary LIM Restricted Probe results",
    );
    expect(page).not.toContain('<dl class="figures-row"');
  });

  test("the result that applies is the first one in view", () => {
    const first = (scenario: string) =>
      /aria-selected="true"[^>]*data-first[^>]*> ?(\w+)/.exec(
        drawn(look, "/cohere/command", scenario),
      )?.[1];
    expect([first("quiet"), first("limited")]).toEqual(["Reachability", "Down"]);
  });

  test("wires stand out where a platform's trouble reaches a provider", () => {
    const wires = (path: string) => {
      const page = drawn(look, path, "cascade");
      return [/<path class="wire troubled"/g, /<path class="wire ?"/g].map((kind) =>
        count(page, kind),
      );
    };
    expect(wires("/openai")).toEqual([1, 5]);
    expect(wires("/platforms/cloudflare")).toEqual([3, 1]);
    expect(wires("/platforms/workos")).toEqual([0, 2]);
  });

  test("the probe chart draws its line, and an area only where the look shows one", () => {
    const page = drawn(look, "/openai", "cascade");
    expect(count(page, /<path class="calm" d="M/g)).toBe(1);
    const foot = /<path class="area" d="M[^"]*(V\d+)Z"/.exec(page)?.[1];
    expect(foot).toBe(look === "orbit" ? "V150" : undefined);
  });

  test("only the latest incident is open", () => {
    const page = drawn(look, "/anthropic/claude-api", "past");
    const incidents = [...page.matchAll(/<li class="incident[^>]*><details( open)?>/g)];
    expect(incidents.map(([, open]) => open)).toEqual([" open", undefined, undefined]);
  });
});
