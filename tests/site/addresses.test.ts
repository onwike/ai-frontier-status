import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { saveSnapshot } from "../../src/collector/snapshots.ts";
import { BOARD_KEY } from "../../src/pages/data.ts";
import { liveBoard } from "../../src/pages/live-board.ts";
import { MOVED } from "../../src/pages/moved.ts";
import { SETTINGS_KEY } from "../../src/site/content.ts";
import site from "../../src/site/index.ts";
import SIGNALS from "../fixtures/content-signals.txt?raw";
import EARLIER from "../fixtures/earlier-addresses.json" with { type: "json" };
import { at, READER, sample } from "../pages/sample.ts";
import { dataFor, scenarios } from "../pages/scenarios.ts";

const { PAGES, SNAPSHOTS } = env as unknown as { PAGES: KVNamespace; SNAPSHOTS: R2Bucket };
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
const ASSETS = {
  fetch: (address: string) => {
    const isList = address.endsWith("/assets.json");
    return Promise.resolve(isList ? Response.json(LOOKS) : new Response(null, { status: 404 }));
  },
} as unknown as Fetcher;

const visit = (path: string, origin = ORIGIN, method = "GET") =>
  site.fetch(
    new Request(`${origin}${path}`, { method }) as never,
    { PAGES, SNAPSHOTS, ASSETS, ORIGIN, ROBOTS },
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
  await saveSnapshot(SNAPSHOTS, new Date("2026-12-17T18:30:00.000Z"), [], new Map());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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
      "og:image:alt":
        "AI Frontier Status: OpenAI. An independent status board for frontier AI providers.",
      "twitter:card": "summary_large_image",
    });
  });

  test("shows the picture of the live look, and the board's on a page without one", async () => {
    const shared = await sharedBy("/anthropic");
    expect(shared["og:image"]).toBe(`${ORIGIN}/assets/board.png`);
    expect(shared["og:image:alt"]).toBe(
      "AI Frontier Status. An independent status board for frontier AI providers.",
    );
    await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "orbit" }));
    expect((await sharedBy("/anthropic"))["og:image"]).toBe(`${ORIGIN}/assets/other.png`);
  });

  test("shows nothing of its own where there is no page", async () => {
    expect(await sharedBy("/nowhere")).toEqual({});
  });
});

test("the sitemap lists every page once, under the address that the page gives as its own", async () => {
  const errors = vi.spyOn(console, "error");
  const pages = await listed();
  expect(pages).toHaveLength(7 + 8 + 19 + 6);
  expect(new Set(pages).size).toBe(pages.length);
  for (const address of pages) {
    const response = await visit(address.slice(ORIGIN.length));
    expect([response.status, ownAddresses(await response.text())]).toEqual([200, [address]]);
  }
  expect(errors).not.toHaveBeenCalledWith("The page data can't be shown.", expect.anything());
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
  // Styles, scripts and data are no pages.
  const isPage = (path: string) => !/^\/(?:assets|api)\/|\.json$/.test(path);
  const paths = new Set(linked.flat().filter(isPage));
  expect([...paths].map((path) => `${ORIGIN}${path}`).sort()).toEqual([...pages].sort());
});

test("the sitemap follows the catalog of the page data", async () => {
  const { catalog, ...data } = sample();
  const providers = catalog.providers.filter(({ id }) => id !== "cohere");
  await PAGES.put(BOARD_KEY, JSON.stringify({ ...data, catalog: { ...catalog, providers } }));
  const pages = await listed();
  expect(pages).toContain(`${ORIGIN}/openai`);
  expect(pages).not.toContain(`${ORIGIN}/cohere`);
});

test("robots.txt allows search and AI answers but no AI training, and has the sitemap", async () => {
  const rules = "User-agent: *\nContent-Signal: ai-train=no, search=yes, ai-input=yes\nAllow: /";
  expect(await read("/robots.txt")).toBe(
    `${SIGNALS}\n${rules}\n\nSitemap: https://status.example.com/sitemap.xml\n`,
  );
});

test.each(["/robots.txt", "/sitemap.xml"])("%s is the same at every host", async (path) => {
  expect(await read(path, ELSEWHERE)).toBe(await read(path));
});

const NOTHING = "default-src 'none'";
/** Chrome shows an XML file with styles and pictures that it adds. */
const XML_VIEW = `${NOTHING}; style-src 'unsafe-inline'; img-src data:`;

/** The files beside the pages, each with its type, its policy and how long a copy counts. */
const BESIDE = [
  ["/robots.txt", "text/plain; charset=utf-8", NOTHING, "public, max-age=60"],
  ["/sitemap.xml", "application/xml; charset=utf-8", XML_VIEW, "public, max-age=60"],
  ["/badge.svg", "image/svg+xml", NOTHING, "public, max-age=60"],
  ["/api/incidents", "application/json", NOTHING, "public, max-age=60"],
  ["/api/status", "application/json", NOTHING, "no-store"],
  ["/api/snapshot?at=1797532200", "application/json", NOTHING, "public, max-age=60"],
] as const;

test.each(BESIDE)("%s comes with the headers of a file that anyone may read", async (...file) => {
  const [path, type, policy, copies] = file;
  expect(Object.fromEntries((await visit(path)).headers)).toEqual({
    "content-type": type,
    "cache-control": copies,
    "content-security-policy": policy,
    "access-control-allow-origin": "*",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    "cross-origin-opener-policy": "same-origin",
  });
});

test.each(BESIDE)("%s can be read, and nothing else", async (path) => {
  const [read, head] = [await visit(path), await visit(path, ORIGIN, "HEAD")];
  expect([head.status, [...head.headers]]).toEqual([200, [...read.headers]]);
  for (const method of ["POST", "OPTIONS"]) {
    const { status, headers } = await visit(path, ORIGIN, method);
    expect([method, status, headers.get("Allow")]).toEqual([method, 405, "GET, HEAD"]);
  }
});

test("the files beside the pages need no look and no assets", async () => {
  // The site keeps the list of assets, so this copy of it starts without one.
  vi.resetModules();
  const { default: fresh } = await import("../../src/site/index.ts");
  const missing = { fetch: () => Promise.reject(new Error("No assets")) } as unknown as Fetcher;
  const visitWithout = (path: string) =>
    fresh.fetch(
      new Request(`${ORIGIN}${path}`) as never,
      { PAGES, SNAPSHOTS, ASSETS: missing, ORIGIN, ROBOTS },
      createExecutionContext(),
    );
  await expect(visitWithout("/")).rejects.toThrow("No assets");
  for (const [path] of BESIDE) {
    expect([path, (await visitWithout(path)).status]).toEqual([path, 200]);
  }
});

describe("the badge", () => {
  const nameOnBadge = async () => /<title>([^<]+)</.exec(await read("/badge.svg"))?.[1];

  test.each(Object.keys(scenarios))("shows the state that the headline marks, %s", async (name) => {
    const data = dataFor(name);
    await PAGES.put(BOARD_KEY, JSON.stringify(data));
    const { tone } = liveBoard(data, READER, "24h");
    expect(await nameOnBadge()).toBe(`AI Frontier Status: ${tone}`);
  });

  test("is Down while a provider is, whatever else is in trouble", async () => {
    const trouble = {
      "cohere/command": ["Down", at(13, 5)],
      "cloudflare/network": ["Degraded", at(13, 10)],
      "openai/chatgpt": ["Degraded", at(13, 15)],
    } as const;
    await PAGES.put(BOARD_KEY, JSON.stringify(sample({ trouble })));
    expect(await nameOnBadge()).toBe("AI Frontier Status: Down");
  });

  test("is Unknown once the last readings are more than 15 minutes old", async () => {
    vi.setSystemTime(READER.now.getTime() + 14 * 60_000);
    expect(await nameOnBadge()).toBe("AI Frontier Status: Operational");
    vi.setSystemTime(READER.now.getTime() + 15 * 60_000);
    expect(await nameOnBadge()).toBe("AI Frontier Status: Unknown");
  });
});

describe("the status", () => {
  const POLLED = "2026-12-17T18:30:39.000Z";
  /** What a check from outside gets this long after the last poll. */
  const statusAfter = async (ms: number) => {
    vi.setSystemTime(Date.parse(POLLED) + ms);
    const answer = await visit("/api/status");
    return [answer.status, await answer.text()];
  };
  const text = (state: string, age_seconds: number, fresh: boolean) =>
    JSON.stringify({ state, polled_at: POLLED, age_seconds, fresh });

  test("holds the state of the board, and the last poll with its age", async () => {
    expect(await statusAfter(41_900)).toEqual([200, text("operational", 41, true)]);
    await PAGES.put(BOARD_KEY, JSON.stringify(dataFor("outage")));
    expect(await statusAfter(41_900)).toEqual([200, text("down", 41, true)]);
  });

  test("answers 503 once the last poll is more than 15 minutes old", async () => {
    expect(await statusAfter(15 * 60_000)).toEqual([200, text("operational", 900, true)]);
    expect(await statusAfter(15 * 60_000 + 1)).toEqual([503, text("unknown", 900, false)]);
    expect(await statusAfter(24 * 60 * 60_000)).toEqual([503, text("unknown", 86_400, false)]);
  });
});

describe("the incidents", () => {
  const incidentsAt = async (query = "") =>
    (await visit(`/api/incidents${query}`)).json<Record<string, unknown[]>>();

  test("come as JSON, the open ones apart from the others", async () => {
    await PAGES.put(BOARD_KEY, JSON.stringify(dataFor("outage")));
    const { open, recent } = await incidentsAt();
    expect(open).toContainEqual(
      expect.objectContaining({
        entity_id: "product:cohere/command",
        title: "Command unavailable",
      }),
    );
    expect(recent).toEqual([]);
  });

  test("of one entity come alone when the address names it", async () => {
    await PAGES.put(BOARD_KEY, JSON.stringify(dataFor("cascade")));
    for (const entity_id of ["platform:cloudflare", "platform:cloudflare/network"]) {
      const { open_count, open } = await incidentsAt(`?entity=${encodeURIComponent(entity_id)}`);
      expect([open_count, open]).toEqual([1, [expect.objectContaining({ entity_id })]]);
    }
    expect(await incidentsAt("?entity=cloudflare")).toMatchObject({ open_count: 0, open: [] });
    expect(await incidentsAt("?entity=")).toEqual(await incidentsAt());
  });
});

describe.each([
  ["missing", null],
  ["of another form", '{"catalog": {}}'],
])("while the page data is %s", (_, value) => {
  beforeEach(async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    vi.spyOn(console, "error").mockReturnValue();
    if (value === null) await PAGES.delete(BOARD_KEY);
    else await PAGES.put(BOARD_KEY, value);
  });

  test("the badge is Unknown, and the sitemap still lists the pages", async () => {
    expect(await read("/badge.svg")).toContain("AI Frontier Status: Unknown");
    expect(await listed()).toContain(`${ORIGIN}/openai/api`);
  });

  test("the status answers 503 without a poll", async () => {
    const answer = await visit("/api/status");
    expect([answer.status, await answer.text()]).toEqual([
      503,
      '{"state":"unknown","polled_at":null,"age_seconds":null,"fresh":false}',
    ]);
    expect(answer.headers.get("Cache-Control")).toBe("no-store");
  });

  test("the incidents answer 503, and nobody keeps the answer", async () => {
    const answer = await visit("/api/incidents");
    expect([answer.status, await answer.text()]).toEqual([503, ""]);
    expect(answer.headers.get("Cache-Control")).toBe("no-store");
    expect(answer.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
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
