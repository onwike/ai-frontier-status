import { expect, test } from "vitest";
import { STALE_AFTER_MINUTES } from "../../src/domain/freshness.ts";
import { inWords } from "../../src/domain/posture.ts";
import { FAILED_PROBES_FOR_DOWN } from "../../src/domain/probes.ts";
import { dataHandling } from "../../src/pages/data-handling.ts";
import { SLOT_MS } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

const SECTIONS = dataHandling(SEED_CATALOG);
const [FEEDS = [], PAGES = [], NEEDS = []] = SECTIONS[0]?.lists ?? [];
const { pages, providers, platforms } = SEED_CATALOG;
const linesOf = (id: string) => {
  const section = SECTIONS.find((one) => one.id === id);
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

test("every platform of the board stands there with what the board reads from it", () => {
  expect(FEEDS.map(({ name }) => name)).toEqual(platforms.map(({ name }) => name));
  const [first, ...others] = platforms;
  const [without = []] = dataHandling({ ...SEED_CATALOG, platforms: others })[0]?.lists ?? [];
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

test("the rules give the numbers that the board works with", () => {
  const minutes = String(SLOT_MS / 60_000);
  expect(linesOf("sources")).toContain(`every ${minutes} minutes a probe sends one`);
  const stale = `Any reading older than ${String(STALE_AFTER_MINUTES)} minutes shows as Unknown.`;
  expect(linesOf("status-rules")).toContain(stale);
  const failed = inWords(FAILED_PROBES_FOR_DOWN);
  expect(linesOf("status-rules")).toContain(`a server error on ${failed} consecutive probes.`);
});

test("the page says what the contact pipeline shows, and from when on", () => {
  expect(linesOf("contact-pipeline").split("\n")).toEqual([
    "The public pipeline stays hidden until the first request reaches the server.",
    "The pipeline shows only the stages and their timings, so names, addresses and message content stay private.",
  ]);
});
