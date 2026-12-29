import { describe, expect, test } from "vitest";
import type { BuildReport } from "../../src/pages/engineering-data.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { build, olderBuild, records, spending } from "../pages/records.ts";
import { at, sample } from "../pages/sample.ts";
import { scenarios } from "../pages/scenarios.ts";
import { BOTH, count, drawn, OWNER } from "./drawn.ts";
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
  "/privacy",
  "/nowhere",
];

describe.each(BOTH)("in the look %s", (look) => {
  describe.each(Object.keys(scenarios))("with the data of %s", (scenario) => {
    test.each(PATHS)("%s is whole markup that doesn't name the look", (path) => {
      const page = drawn(look, path, scenario);
      expectWholeMarkup(page);
      const tags = page.match(/<[^>]+>/g)?.join("");
      expect(tags).not.toMatch(/orbit|chart(?!-)(?!s?")/i);
    });
  });

  test("every page ends with the owner's name and links, and none holds an email address", () => {
    for (const path of [...pathsOf(SEED_CATALOG), "/nowhere"]) {
      const page = drawn(look, path);
      const foot = page.slice(page.indexOf("<footer"));
      expect(wordsOf(foot)).toContain("Jane Doe builds and runs this board.");
      expect([path, ...Array.from(foot.matchAll(/ href="([^"]*)"/g), ([, to]) => to)]).toEqual([
        path,
        "/engineering",
        "/about",
        "/contact",
        OWNER.linkedin,
        "https://github.com/onwike",
        OWNER.resume,
        "https://github.com/onwike/ai-frontier-status",
        "/data",
        "/privacy",
      ]);
      expect(page).not.toMatch(/mailto:|\S@\S/);
    }
  });

  test("each result of a gate and each share leads to the report of the build", () => {
    const links = /<a class="figure" href="\/engineering\/build\.json">/g;
    expect(count(drawn(look, "/engineering"), links)).toBe(2 * 5 + 2 * 2);
  });

  test("the time of each job has figures of one width and leads to its record", () => {
    const times =
      /<span class="mono"><a class="figure" href="\/engineering\/processor\.json">\d+ ms</g;
    expect(count(drawn(look, "/engineering"), times)).toBe(8);
  });

  test("the block about the status rules needs at least one, and a fold needs more", () => {
    const [newest] = build().rules ?? [];
    const partsWith = (report: BuildReport) => {
      const page = drawn(look, "/engineering", "quiet", { build: report });
      return [/>Test-driven development</, /<details class="rest">/].map((part) => part.test(page));
    };
    expect(partsWith(build())).toEqual([true, true]);
    expect(partsWith({ ...build(), rules: newest ? [newest] : [] })).toEqual([true, false]);
    expect(partsWith(olderBuild())).toEqual([false, false]);
  });

  test("the timing of the polls is one picture", () => {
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
    const { reliability, ...rest } = records();
    const calm = pictures({ ...rest, reliability: { ...reliability, hours: [] } });
    expect(count(calm?.[0] ?? "", /<path/g)).toBe(1);
  });

  test("each of 60 alarms has a row", () => {
    const { reliability, ...rest } = records();
    const alarms = Array.from({ length: 60 }, (_, index) => ({
      kind: "overdue job",
      subject: "probes",
      raisedAt: at(12, -index).toISOString(),
      clearedAt: at(12, 1 - index).toISOString(),
    }));
    const recorded = { ...rest, reliability: { ...reliability, alarms } };
    const page = drawn(look, "/engineering", "quiet", recorded);
    const [inView = "", older = ""] = page.split(/<summary><span>57 more</);
    expect([inView, older].map((part) => count(part, />Overdue job</g))).toEqual([3, 57]);
  });

  test.each([
    ["sources", "Google Cloud"],
    ["unknown", "No feed"],
  ])("the table below the heading of the %s stands behind a line", (id, first) => {
    const [, block = ""] = drawn(look, "/engineering").split(`<h3 id="${id}">`);
    const [above, table] = (block.split("<h3")[0] ?? "").split('<details class="behind">');
    expect(above).not.toContain(first);
    expect(table).toContain(` aria-labelledby="${id}"`);
    expect(table).toContain(`>${first}<`);
  });

  test("the cost has the last tab", () => {
    const tabs = drawn(look, "/engineering").matchAll(
      / role="tab"[^>]*><span[^>]*>\d+<\/span>([^<]+)</g,
    );
    expect(Array.from(tabs, ([, name]) => name?.trim()).at(-1)).toBe("Cost Center");
  });

  test.each([
    ["· Estimate $4.27 AI tokens used today. 48,210", { spending: spending() }, 2],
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

  test("the probe's way goes round a corner in one look, and in a curve in the other", () => {
    const probe = /<g class="way-probe"><path class="dashed" d="([^"]+)"\s*\/>(<path)?/;
    const [, line, arrow] = probe.exec(drawn(look, "/engineering")) ?? [];
    const own = { chart: ["M210 122H400V82", "<path"], orbit: ["M210 122C300 122 300 70 370 64"] };
    expect([line, arrow].filter(Boolean)).toEqual(own[look as keyof typeof own]);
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

  test("the line about the platforms sets the names of the ones that run something apart", () => {
    const lineOf = (path: string) =>
      /<h2 id="dependencies">(.*?)<\/h2>/.exec(drawn(look, path))?.[1];
    expect(lineOf("/anthropic")).toBe(
      "Runs on <span>Cloudflare, AWS, Google Cloud and Azure</span> and uses WorkOS for single sign-on.",
    );
    expect(lineOf("/deepseek")).toBe("The hosted API and chat app run on in-house infrastructure.");
    expect(lineOf("/openai/dots")).toBe("Depends on ChatGPT.");
    expect(lineOf("/platforms/workos")).not.toContain("<span>");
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

  test("real requests stand beside the official status, whether or not a probe does", () => {
    const record = { at: at(13, 9).toISOString(), ms: 812, asked: 24, answered: 24 };
    const { catalog } = sample();
    const providers = catalog.providers.map(({ drawn, ...provider }) =>
      provider.id === "openai" && drawn ? { ...provider, drawn } : provider,
    );
    const requests = { openai: record, meta: record };
    const data = sample({ more: { requests, catalog: { ...catalog, providers } } });
    const found =
      "Real requests, every hour Secondary Last result, 1:09 PM 812 ms Real requests answered over 24 hours 100.00%";
    for (const path of ["/openai", "/meta"]) {
      const page = drawn(look, path, data);
      expectWholeMarkup(page);
      expect(wordsOf(page)).toContain("Official status page Primary");
      expect(wordsOf(page).includes("Official status and probe")).toBe(path === "/openai");
      expect(wordsOf(page)).toContain(found);
      expect(wordsOf(drawn(look, path))).not.toContain("Real requests");
    }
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
