import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BOARD_KEY } from "../../src/pages/data.ts";
import { liveBoard } from "../../src/pages/live-board.ts";
import { MOVED } from "../../src/pages/moved.ts";
import { SETTINGS_KEY } from "../../src/site/content.ts";
import site from "../../src/site/index.ts";
import config from "../../wrangler.site.jsonc?raw";
import EARLIER from "../fixtures/earlier-addresses.json" with { type: "json" };
import { READER, sample } from "../pages/sample.ts";
import { dataFor, scenarios } from "../pages/scenarios.ts";

const { PAGES } = env as unknown as { PAGES: KVNamespace };
const ORIGIN = "https://status.example.com";
/** Another address of the same site. */
const ELSEWHERE = "https://preview.example.net";
const ROBOTS = "all";
const FILES = {
  style: "/assets/one.css",
  font: "/assets/one.woff2",
  icon: "/assets/one.svg",
  script: "/assets/one.js",
};
const LOOKS = {
  chart: { ...FILES, cards: { "/": "/assets/board.png", "/openai": "/assets/openai.png" } },
  orbit: { ...FILES, cards: { "/": "/assets/other.png" } },
};
const ASSETS = { fetch: () => Promise.resolve(Response.json(LOOKS)) } as unknown as Fetcher;

const visit = (path: string, origin = ORIGIN) =>
  site.fetch(
    new Request(`${origin}${path}`) as never,
    { PAGES, ASSETS, ORIGIN, ROBOTS },
    createExecutionContext(),
  );
const read = async (path: string, origin?: string) => (await visit(path, origin)).text();
/** Where an address leads to. */
const next = async (path: string, origin?: string) =>
  (await visit(path, origin)).headers.get("Location");
/** The addresses that a page gives as its own. */
const ownAddresses = (page: string) =>
  [...page.matchAll(/<link rel="canonical" href="([^"]+)" \/>/g)].map(([, address]) => address);
/** What the sites where people share a page read about it. */
const sharedBy = async (path: string) =>
  Object.fromEntries(
    [...(await read(path)).matchAll(/<meta \w+="((?:og|twitter):[^"]+)" content="([^"]*)"/g)].map(
      ([, name = "", text]) => [name, text],
    ),
  );
const listed = async () =>
  [...(await read("/sitemap.xml")).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, one = ""]) => one);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: READER.now });
  await PAGES.put(BOARD_KEY, JSON.stringify(sample()));
  await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "chart" }));
});
afterEach(() => {
  vi.useRealTimers();
});

test("search engines list the site at its address, and leave preview out", () => {
  expect(config).toContain(
    '"vars": { "ORIGIN": "https://ai-frontier-status.onwike.workers.dev", "ROBOTS": "all" }',
  );
  expect(config).toContain('"ROBOTS": "noindex"');
});

test("a page has one address, whatever follows it and wherever the request went", async () => {
  expect(ownAddresses(await read("/"))).toEqual([`${ORIGIN}/`]);
  expect(ownAddresses(await read("/?range=7d"))).toEqual([`${ORIGIN}/`]);
  const elsewhere = await visit("/openai/api?from=a-friend", ELSEWHERE);
  expect(elsewhere.status).toBe(200);
  expect(ownAddresses(await elsewhere.text())).toEqual([`${ORIGIN}/openai/api`]);
});

test("an address without a page names no other one", async () => {
  expect(ownAddresses(await read("/nowhere"))).toEqual([]);
});

describe("a shared link", () => {
  test("shows the title, the text and the picture of its page", async () => {
    expect(await sharedBy("/openai?from=a-friend")).toEqual({
      "og:type": "website",
      "og:url": `${ORIGIN}/openai`,
      "og:title": "AI Frontier Status: OpenAI",
      "og:description": "Live status for OpenAI: components, dependencies and incidents.",
      "og:image": `${ORIGIN}/assets/openai.png`,
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt": "An independent status board for frontier AI providers.",
      "twitter:card": "summary_large_image",
    });
  });

  test("shows the picture of the live look, and the board's on a page without one", async () => {
    const picture = async () => (await sharedBy("/anthropic"))["og:image"];
    expect(await picture()).toBe(`${ORIGIN}/assets/board.png`);
    await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "orbit" }));
    expect(await picture()).toBe(`${ORIGIN}/assets/other.png`);
  });

  test("shows nothing of its own where there is no page", async () => {
    expect(await sharedBy("/nowhere")).toEqual({});
  });
});

test("the sitemap lists every page once, under the address that the page gives as its own", async () => {
  const pages = await listed();
  expect(pages).toHaveLength(6 + 8 + 19 + 6);
  expect(new Set(pages).size).toBe(pages.length);
  for (const address of pages) {
    const response = await visit(address.slice(ORIGIN.length));
    expect([response.status, ownAddresses(await response.text())]).toEqual([200, [address]]);
  }
});

test("every page that another page links to is on the sitemap", async () => {
  const pages = await listed();
  const linked = await Promise.all(
    pages.map(async (address) =>
      [...(await read(address.slice(ORIGIN.length))).matchAll(/ href="(\/[^"#?]*)[^"]*"/g)].map(
        ([, path = ""]) => path,
      ),
    ),
  );
  const paths = new Set(linked.flat().filter((path) => !path.startsWith("/assets/")));
  expect([...paths].map((path) => `${ORIGIN}${path}`).sort()).toEqual([...pages].sort());
});

test("robots.txt lets search engines in and names the sitemap", async () => {
  expect(await read("/robots.txt")).toBe(
    "User-agent: *\nAllow: /\n\nSitemap: https://status.example.com/sitemap.xml\n",
  );
});

test.each([
  ["/robots.txt", "text/plain; charset=utf-8"],
  ["/sitemap.xml", "application/xml; charset=utf-8"],
  ["/badge.svg", "image/svg+xml"],
  ["/api/incidents", "application/json"],
])("%s comes with the headers of a file that anyone may read", async (path, type) => {
  expect(Object.fromEntries((await visit(path)).headers)).toEqual({
    "content-type": type,
    "cache-control": "public, max-age=60",
    "content-security-policy": "default-src 'none'",
    "access-control-allow-origin": "*",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    "cross-origin-opener-policy": "same-origin",
  });
});

describe("the badge", () => {
  const nameOnBadge = async () => /<title>([^<]+)</.exec(await read("/badge.svg"))?.[1];

  test.each(Object.keys(scenarios))("shows the state that the headline marks, %s", async (name) => {
    const data = dataFor(name);
    await PAGES.put(BOARD_KEY, JSON.stringify(data));
    const { tone } = liveBoard(data, READER, "24h");
    expect(await nameOnBadge()).toBe(`AI Frontier Status: ${tone}`);
  });

  test("is Unknown once the last readings are more than 15 minutes old", async () => {
    vi.setSystemTime(READER.now.getTime() + 14 * 60_000);
    expect(await nameOnBadge()).toBe("AI Frontier Status: Operational");
    vi.setSystemTime(READER.now.getTime() + 15 * 60_000);
    expect(await nameOnBadge()).toBe("AI Frontier Status: Unknown");
  });
});

test("the incidents come as JSON, the open ones apart from the others", async () => {
  await PAGES.put(BOARD_KEY, JSON.stringify(dataFor("outage")));
  const { open, recent } = await (await visit("/api/incidents")).json<Record<string, unknown[]>>();
  expect(open).toContainEqual(
    expect.objectContaining({ entity_id: "product:cohere/command", title: "Command unavailable" }),
  );
  expect(recent).toEqual([]);
});

describe("an earlier address", () => {
  test.each(EARLIER)("%s ends on a page, at once and for good", async (path) => {
    let response = await visit(`${path}?from=a-friend`);
    if (response.status === 308) {
      const next = new URL(response.headers.get("Location") ?? "");
      expect([next.origin, next.search]).toEqual([ORIGIN, "?from=a-friend"]);
      response = await visit(next.pathname);
      expect(ownAddresses(await response.text())).toEqual([`${ORIGIN}${next.pathname}`]);
    }
    expect(response.status).toBe(200);
  });

  test("leads to the page about the same thing, or to its provider", async () => {
    expect(await next("/xai/grok-api")).toBe(`${ORIGIN}/spacexsi/api`);
    expect(await next("/perplexity/sonar-api")).toBe(`${ORIGIN}/perplexity/agent-api`);
    expect(await next("/openai/sora")).toBe(`${ORIGIN}/openai`);
    expect(await next("/dep/gcp-us-central1")).toBe(`${ORIGIN}/platforms/google-cloud`);
    expect(await next("/xai/")).toBe(`${ORIGIN}/spacexsi`);
  });

  test.each([
    ["/openai/realtime-api", "/openai/api", "Realtime"],
    ["/openai/image-api", "/openai/api", "Images"],
    ["/google/vertex-studio", "/google/agent-platform", "Agent Studio on Agent Platform"],
    ["/xai/grok-in-x", "/spacexsi/grok", "Grok in X"],
  ])("%s leads to %s, which lists it", async (path, page, component) => {
    expect(await next(path)).toBe(`${ORIGIN}${page}`);
    expect(await read(page)).toContain(component);
  });

  test("is one of these, and no other address leads on", () => {
    expect(EARLIER).toEqual(expect.arrayContaining(Object.keys(MOVED)));
  });
});

test("an address with extra slashes leads to the one without them", async () => {
  expect(await next("//openai")).toBe(`${ORIGIN}/openai`);
  expect(await next("/openai//api//?range=7d")).toBe(`${ORIGIN}/openai/api?range=7d`);
  expect(await next("//xai")).toBe(`${ORIGIN}/spacexsi`);
  // The longest address that Cloudflare lets through has 16 KB.
  expect(await next(`${"/".repeat(16_000)}openai`)).toBe(`${ORIGIN}/openai`);
});

test("an address leads on at the host that the request went to", async () => {
  expect(await next("/xai", ELSEWHERE)).toBe(`${ELSEWHERE}/spacexsi`);
});
