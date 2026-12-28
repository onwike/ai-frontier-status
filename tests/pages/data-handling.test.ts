import { describe, expect, test } from "vitest";
import { STALE_AFTER_MINUTES } from "../../src/domain/freshness.ts";
import { inWords } from "../../src/domain/posture.ts";
import { FAILED_PROBES_FOR_DOWN } from "../../src/domain/probes.ts";
import { dataHandling } from "../../src/pages/data-handling.ts";
import { SLOT_MS, type PageData } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { READER, sample } from "./sample.ts";

const sectionsOf = (more: Partial<PageData>) => dataHandling(sample({ more }), READER).sections;
const SECTIONS = sectionsOf({});
/** The page once a provider has answered real requests */
const ASKED = sectionsOf({
  requests: { openai: { at: "2026-12-17T18:09:00.000Z", ms: 812, asked: 24, answered: 23 } },
});
const listsOf = (sections: typeof SECTIONS) => (sections[0]?.lists ?? []).map(({ terms }) => terms);
const [FEEDS = [], PAGES = [], NEEDS = [], PROBED = []] = listsOf(SECTIONS);
const { pages, providers, platforms } = SEED_CATALOG;
const linesOf = (id: string, sections = SECTIONS) => {
  const section = sections.find((one) => one.id === id);
  return [...(section?.text ?? []), ...(section?.rules ?? [])].join("\n");
};

test("the page has its sections in order", () => {
  expect(SECTIONS.map(({ heading }) => heading)).toEqual([
    "Sources",
    "Status rules",
    "Probe classes",
    "Figures",
    "Contact pipeline",
    "Retention",
  ]);
});

test("the real requests have a section once there are any", () => {
  const ids = (sections: typeof SECTIONS) => sections.map(({ id }) => id);
  expect(ids(ASKED).filter((id) => !ids(SECTIONS).includes(id))).toEqual(["real-requests"]);
  expect(ids(sectionsOf({ requests: {} }))).toEqual(ids(SECTIONS));
  const section = ASKED.find(({ id }) => id === "real-requests");
  expect(section?.heading).toBe("Real requests");
  expect(section?.text).toEqual([
    "Once an hour, the board sends each provider one short request through its API. The model, the response time, the tokens and the cost are kept for 30 days.",
  ]);
});

test("every platform of the board stands there with what the board reads from it", () => {
  expect(FEEDS.map(({ name }) => name)).toEqual(platforms.map(({ name }) => name));
  const [first, ...others] = platforms;
  const catalog = { ...SEED_CATALOG, platforms: others };
  const [without = []] = listsOf(sectionsOf({ catalog }));
  expect(without.map(({ name }) => name)).not.toContain(first?.name);
});

test("every official status page comes with the page that names it and its incident feed", () => {
  const addresses = PAGES.flatMap(({ links = [] }) => links.map(({ href }) => href));
  // The entries of AWS stand for one page.
  for (const [url, [first]] of Map.groupBy(Object.values(pages), (page) => page.url)) {
    expect(addresses).toEqual(expect.arrayContaining([url, first?.namedBy?.url]));
    if (first?.history) expect(addresses).toContain(first.history.url);
  }
  const linksOf = (wanted: string) => PAGES.find(({ name }) => name === wanted)?.links;
  expect(linksOf("OpenAI")).toEqual([
    { href: "https://status.openai.com/", name: "status.openai.com" },
    { href: "https://openai.com/", name: "Source", about: "status.openai.com" },
    {
      href: "https://status.openai.com/api/v2/incidents.json",
      name: "Incident feed",
      about: "status.openai.com",
    },
  ]);
  expect(linksOf("AWS")?.map(({ name }) => name)).toEqual([
    "health.aws.amazon.com/health/status",
    "Source",
    "Incident feed",
  ]);
});

test("a provider with several status pages has an entry for each", () => {
  expect(PAGES.map(({ name }) => name)).toEqual([
    "OpenAI",
    "Anthropic",
    "Google Gemini / Gemini API",
    "Google Gemini / Gemini platform",
    "SpaceXSI",
    "DeepSeek",
    "Cohere",
    "Perplexity",
    "Meta",
    ...platforms.map(({ name }) => name),
  ]);
});

test("every dependency of a product comes with its source", () => {
  expect(NEEDS.map(({ name, links = [] }) => [name, ...links.map(({ href }) => href)])).toEqual(
    providers.flatMap((provider) =>
      provider.products.flatMap((product) =>
        product.dependsOn.map(({ evidence }) => [
          `${provider.name} / ${product.name}`,
          evidence.url,
        ]),
      ),
    ),
  );
  const lines = new Map(NEEDS.map(({ name, text }) => [name, text]));
  expect(lines.get("OpenAI / ChatGPT")).toBe(
    "Depends on Azure, AWS, Google Cloud, Oracle Cloud, Cloudflare and WorkOS.",
  );
  expect(lines.get("Meta / Muse")).toBe("Depends on WhatsApp.");
});

test("every product with a probe stands there with the address that the probe asks", () => {
  expect(PROBED.map(({ name, links = [] }) => [name, ...links.map(({ href }) => href)])).toEqual(
    providers.flatMap((provider) =>
      provider.products.flatMap(({ name, probe }) =>
        probe ? [[`${provider.name} / ${name}`, probe]] : [],
      ),
    ),
  );
  expect(PROBED[0]?.links?.[0]?.name).toBe("chatgpt.com");
});

test("the board's own data leads to its last snapshot once there is a poll", () => {
  const addressesOf = (more: Partial<PageData>) =>
    listsOf(sectionsOf(more))[4]?.[0]?.links?.map(({ href }) => href);
  const board = ["/api/status", "/api/incidents"];
  expect(addressesOf({ polledAt: "2026-12-17T18:30:39.900Z" })).toEqual([
    ...board,
    "/api/snapshot?at=1797532239",
  ]);
  expect(addressesOf({ polledAt: null })).toEqual(board);
});

test("the rules give the numbers that the board works with", () => {
  const minutes = String(SLOT_MS / 60_000);
  expect(linesOf("sources")).toContain(`Every ${minutes} minutes, a probe sends one`);
  const stale = `Any reading older than ${String(STALE_AFTER_MINUTES)} minutes shows as Unknown.`;
  expect(linesOf("status-rules")).toContain(stale);
  const failed = inWords(FAILED_PROBES_FOR_DOWN);
  expect(linesOf("status-rules")).toContain(`a server error on ${failed} consecutive probes.`);
});

describe("where the earlier figures come from", () => {
  /** 10:20 PM on December 9 for the reader in New York */
  const at = "2026-12-10T03:20:31.000Z";
  const figuresOf = (more: Partial<PageData>) => linesOf("figures", sectionsOf(more));

  test("stands there with the date of the first poll, and with everything that begins with it", () => {
    const first = ["workos", "cloudflare", "meta", "google"];
    expect(figuresOf({ began: { at, first } }).split("\n").at(-1)).toBe(
      "The board’s own polls began on Dec 9, 2026. Earlier figures come from version one of the board, and those for Google Gemini, Meta, Cloudflare and WorkOS begin with the first poll.",
    );
    expect(figuresOf({ began: { at, first: [] } })).toMatch(
      /Earlier figures come from version one of the board\.$/,
    );
  });

  test.each([
    ["the charts hold none", { began: null }],
    ["nobody noted the first poll", {}],
  ])("is left out while %s", (_, more) => {
    expect(figuresOf(more)).toMatch(/in the viewer’s time zone\.$/);
  });
});

test("the share of real requests has its definition once there are any", () => {
  const line =
    "“Real requests answered” is the share of valid requests that got an answer over 24 hours.";
  expect(linesOf("figures", ASKED)).toContain(line);
  expect(linesOf("figures", sectionsOf({ requests: {} }))).not.toContain(line);
  expect(linesOf("figures")).not.toContain(line);
});

test("the page says what the contact pipeline shows, and from when on", () => {
  expect(linesOf("contact-pipeline").split("\n")).toEqual([
    "The public pipeline stays hidden until the first request reaches the server.",
    "The pipeline shows only the stages and the time of each request, so names, addresses and message content stay private.",
  ]);
});

test("a line about a figure starts with the figure's name in quotation marks", () => {
  const rules = linesOf("figures", ASKED).split("\n");
  expect(rules.flatMap((rule) => /^“(.+?)” /.exec(rule)?.[1] ?? [])).toEqual([
    "Availability",
    "Availability",
    "Probe checks answered",
    "Nominal response",
    "Spent this month",
    "Real requests answered",
  ]);
});
