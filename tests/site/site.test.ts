import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { saveSnapshot } from "../../src/collector/snapshots.ts";
import { BOARD_KEY } from "../../src/pages/data.ts";
import { ENGINEERING_KEY } from "../../src/pages/engineering-data.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SPENDING_KEY } from "../../src/pages/spending-data.ts";
import { FALLBACKS_KEY, SETTINGS_KEY } from "../../src/site/content.ts";
import { FILES } from "../../src/site/files.ts";
import * as entry from "../../src/site/index.ts";
import { readBuild } from "../../src/site/assets.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import config from "../../wrangler.site.jsonc?raw";
import { build, olderBuild, records, spending } from "../pages/records.ts";
import { at, READER, sample } from "../pages/sample.ts";

const { PAGES, SNAPSHOTS } = env as unknown as { PAGES: KVNamespace; SNAPSHOTS: R2Bucket };
const filesOf = (look: string) => ({
  style: `/assets/${look}.css`,
  engineering: `/assets/${look}-engineering.css`,
  font: `/assets/${look}.woff2`,
  icon: `/assets/${look}.svg`,
  script: `/assets/${look}.js`,
});
/** What the build of the site leaves behind. */
const built = new Map<string, unknown>([
  ["/assets.json", { chart: filesOf("one"), orbit: filesOf("two") }],
]);
const ASSETS = {
  fetch: (address: string) => {
    const file = built.get(new URL(address).pathname);
    return Promise.resolve(file ? Response.json(file) : new Response(null, { status: 404 }));
  },
} as unknown as Fetcher;
/** The look of a page, going by its files. */
const lookOf = (page: string) => [...page.matchAll(/assets\/(\w+)\./g)].map(([, name]) => name);

const visit = async (
  path = "/",
  init?: RequestInit<RequestInitCfProperties>,
  pages = PAGES,
  settings: { OWNER?: string } = {},
): Promise<Response> => {
  const ORIGIN = "https://status.example.com";
  const ctx = createExecutionContext();
  const response = await entry.default.fetch(
    new Request(`${ORIGIN}${path}`, init) as never,
    { PAGES: pages, SNAPSHOTS, ASSETS, ORIGIN, ROBOTS: "all", ...settings },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
};
const read = async (...visited: Parameters<typeof visit>) => (await visit(...visited)).text();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: READER.now });
  await PAGES.put(BOARD_KEY, JSON.stringify(sample()));
  await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "chart" }));
  await PAGES.delete(FALLBACKS_KEY);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the owner's details, from a setting that holds JSON", () => {
  const owner = {
    name: "Jane Doe",
    about: "I’ve kept services running for ten years.",
    linkedin: "https://linkedin.example.com/jane",
    resume: "https://example.com/resume.pdf",
  };
  const about = (OWNER: string) => read("/about", undefined, PAGES, { OWNER });

  test("the name, the paragraph and the links show on the pages", async () => {
    const page = await about(JSON.stringify(owner));
    for (const text of ["Jane Doe builds and runs this board.", owner.about]) {
      expect(page).toContain(text);
    }
    for (const address of [owner.linkedin, owner.resume]) {
      expect(page.split(`href="${address}"`)).toHaveLength(3);
    }
  });

  test.each([
    ["no JSON", '{"name": "Jane'],
    ["a list", "[]"],
    ["an empty text", ""],
  ])("%s leaves the page without them, and the log says so", async (_, text) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await about(text)).toBe(await read("/about"));
    expect(log.mock.calls).toEqual([["The setting OWNER holds no JSON object."]]);
  });

  test("a value of the wrong kind stays out, and the log names it without its text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const damaged = { ...owner, about: 5, linkedin: "javascript:alert(1)", resume: "example.com" };
    const page = await about(JSON.stringify(damaged));
    expect(page).toContain("Jane Doe builds and runs this board.");
    expect(page).not.toMatch(/LinkedIn|Resume/);
    expect(log.mock.calls).toEqual(
      ["about", "linkedin", "resume"].map((name) => [`The setting OWNER has no fitting ${name}.`]),
    );
  });
});

test("the entry file exports the handler alone", () => {
  expect(Object.keys(entry)).toEqual(["default"]);
});

test("the configuration serves an asset by itself and sends every other request to the Worker", () => {
  expect(config).toContain('"run_worker_first": ["/assets.json", "/build.json"]');
  expect(config).not.toContain("not_found_handling");
});

test("the configuration keeps no log of single requests", () => {
  expect(config).toContain(
    '"observability": { "logs": { "enabled": true, "invocation_logs": false } }',
  );
});

describe("the headers", () => {
  const every = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-cache",
    "content-security-policy-report-only":
      "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    "cross-origin-opener-policy": "same-origin",
  };
  const page = { ...every, "x-robots-tag": "all" };
  const headersOf = (response: Response) => Object.fromEntries(response.headers);

  test("are the same on every page", async () => {
    for (const path of pathsOf(SEED_CATALOG)) {
      const response = await visit(path);
      expect([path, response.status, headersOf(response)]).toEqual([path, 200, page]);
    }
  });

  test("come without the page when a request asks for them alone", async () => {
    const response = await visit("/", { method: "HEAD" });
    expect([response.status, headersOf(response)]).toEqual([200, page]);
  });

  test("come with a page that says so where there is none", async () => {
    for (const path of ["/nowhere", "/openai/api/more", "/assets/gone.css"]) {
      const response = await visit(path);
      expect([path, response.status, headersOf(response)]).toEqual([path, 404, page]);
    }
  });

  test("come with every answer that has no page", async () => {
    const moved = await visit("/openai/");
    const location = "https://status.example.com/openai";
    expect([moved.status, headersOf(moved)]).toEqual([308, { ...every, location }]);
    const sent = await visit("/", { method: "POST" });
    expect([sent.status, headersOf(sent)]).toEqual([405, { ...every, allow: "GET, HEAD" }]);
  });
});

describe("the Live board", () => {
  test("is a whole document with the files of the live look", async () => {
    const page = await read();
    expect(page).toMatch(/^<!doctype html>\s*<html lang="en"/);
    expect(page).toContain("<title>AI Frontier Status: Live board</title>");
    expect(page).toContain('<link rel="stylesheet" href="/assets/one.css" />');
    expect(page).toMatch(
      /<link rel="preload" href="\/assets\/one.woff2" as="font"[^>]* crossorigin/,
    );
    expect(page).toContain("providers report normal operation.");
  });

  test("leaves the styles of the engineering page to that page", async () => {
    const styles = '<link rel="stylesheet" href="/assets/one-engineering.css" />';
    expect(await read("/engineering")).toContain(styles);
    expect(await read()).not.toContain(styles);
  });

  test("shows the range that its address asks for", async () => {
    const current = async (path: string) =>
      /aria-current="true"[^>]*>([^<]+)</.exec(await read(path));
    expect((await current("/?range=7d"))?.[1]).toBe("7 days");
    expect((await current("/"))?.[1]).toBe("24 hours");
    expect((await current("/?range=toString"))?.[1]).toBe("24 hours");
  });
});

describe("the other pages", () => {
  test.each([
    ["/providers", "Providers", "8 providers and 19 products"],
    ["/anthropic", "Anthropic", "All four components report normal operation."],
    ["/openai/api", "OpenAI / API", "All 14 components report normal operation."],
    [
      "/platforms/aws",
      "AWS",
      "US East (N. Virginia) and US West (Oregon) report normal operation.",
    ],
    ["/engineering", "Engineering", "Every state on the board comes from an official status page."],
    ["/data", "Data handling", "Any reading older than 15 minutes shows as Unknown."],
    ["/privacy", "Privacy policy", "The site sets no cookies."],
    ["/about", "About", "I built this board to read every one of those official pages"],
  ])("%s has its own title and content", async (path, title, content) => {
    const response = await visit(path);
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page).toContain(`<title>AI Frontier Status: ${title}</title>`);
    expect(page).toContain(content);
  });

  test("an address that ends in a slash leads to the one without", async () => {
    const response = await visit("/openai/?range=7d");
    expect([response.status, response.headers.get("Location")]).toEqual([
      308,
      "https://status.example.com/openai?range=7d",
    ]);
  });
});

describe("the board's records about itself", () => {
  test("show on the engineering page, which leaves out what isn't there", async () => {
    await PAGES.put(ENGINEERING_KEY, JSON.stringify(records()));
    expect(await read("/engineering")).toContain(
      '<a class="figure" href="/engineering/runs.json">6:30 PM · succeeded</a>',
    );
    for (const value of ["null", '{"runs": null}']) {
      vi.spyOn(console, "error").mockReturnValue();
      await PAGES.put(ENGINEERING_KEY, value);
      const response = await visit("/engineering");
      expect(response.status).toBe(200);
      const page = await response.text();
      expect(page).toContain("How it works");
      expect(page).not.toContain("succeeded");
    }
  });

  test("come from two entries, and each shows without the other", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const shows = async (figure: string) =>
      (await read("/engineering")).includes(`json">${figure}</a>`);
    await PAGES.put(ENGINEERING_KEY, "{");
    await PAGES.put(SPENDING_KEY, JSON.stringify(spending()));
    expect([await shows("6:30 PM · succeeded"), await shows("$4.27")]).toEqual([false, true]);
    await PAGES.put(ENGINEERING_KEY, JSON.stringify(records()));
    await PAGES.put(SPENDING_KEY, "{");
    expect([await shows("6:30 PM · succeeded"), await shows("$4.27")]).toEqual([true, false]);
  });

  test("are missing without a store, and the page still answers", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const get = () => {
      throw new Error("There is no store.");
    };
    const none = { get } as unknown as KVNamespace;
    expect((await visit("/engineering", undefined, none)).status).toBe(200);
    expect((await visit("/engineering/spending.json", undefined, none)).status).toBe(404);
  });

  test("stand at an address each, as the collector wrote them", async () => {
    await PAGES.put(ENGINEERING_KEY, JSON.stringify(records()));
    await PAGES.put(SPENDING_KEY, JSON.stringify(spending()));
    const { headers } = await visit("/api/incidents");
    for (const [part, record] of Object.entries({ ...records(), spending: spending() })) {
      const response = await visit(`/engineering/${part}.json`);
      expect(Object.fromEntries(response.headers)).toEqual(Object.fromEntries(headers));
      expect(await response.json()).toEqual(record);
    }
  });

  test("are missing while the collector hasn't run or under another name", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const statusOf = async (part: string) => (await visit(`/engineering/${part}.json`)).status;
    await PAGES.delete(ENGINEERING_KEY);
    await PAGES.delete(SPENDING_KEY);
    expect(await statusOf("runs")).toBe(404);
    expect(await statusOf("spending")).toBe(404);
    await PAGES.put(ENGINEERING_KEY, "{");
    expect(await statusOf("runs")).toBe(404);
    await PAGES.put(ENGINEERING_KEY, JSON.stringify(records()));
    expect(await statusOf("constructor")).toBe(404);
    expect(await statusOf("runs")).toBe(200);
  });
});

describe("the report of the build", () => {
  afterEach(() => built.delete("/build.json"));

  test("stands on the engineering page and at an address of its own", async () => {
    built.set("/build.json", build());
    const response = await visit("/engineering/build.json");
    const { headers } = await visit("/api/incidents");
    expect(Object.fromEntries(response.headers)).toEqual(Object.fromEntries(headers));
    expect(await response.json()).toEqual(build());
    expect(await read("/engineering")).toContain(
      '<a class="figure" href="/engineering/build.json">1,103 passed</a>',
    );
  });

  test("shows what it holds when an older run made it", async () => {
    built.set("/build.json", olderBuild());
    const page = await read("/engineering");
    expect(page).toContain('<a class="figure" href="/engineering/build.json">1,103 passed</a>');
    expect(page).not.toContain("Coverage");
  });

  test("is missing on a site that was built without one", async () => {
    expect((await visit("/engineering/build.json")).status).toBe(404);
    expect(await read("/engineering")).not.toContain("Tests and gates");
  });

  test.each([
    ["is cut off", () => Promise.resolve(new Response('{"commit": "1a2'))],
    ["is out of reach", () => Promise.reject(new Error("The files are away."))],
  ])("counts as missing while it %s, and leaves a line in the log", async (_, fetch) => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    expect(await readBuild({ fetch } as unknown as Fetcher)).toBeNull();
    expect(log).toHaveBeenCalledOnce();
  });
});

test("the data page names every address that gives data as JSON, and each one answers", async () => {
  await PAGES.put(ENGINEERING_KEY, JSON.stringify(records()));
  await PAGES.put(SPENDING_KEY, JSON.stringify(spending()));
  await saveSnapshot(SNAPSHOTS, at(13, 30), [], new Map());
  built.set("/build.json", build());
  const addresses = Array.from(
    (await read("/data")).matchAll(/href="(\/(?:api|engineering)\/[^"]+)"/g),
    ([, address = ""]) => address,
  );
  for (const address of addresses) {
    const { status, headers } = await visit(address);
    expect([address, status, headers.get("Content-Type")]).toEqual([
      address,
      200,
      "application/json",
    ]);
  }
  built.delete("/build.json");
  const files = Object.entries(FILES).filter(([, { type }]) => type === "application/json");
  const parts = Object.keys({ ...records(), spending: spending(), build: build() });
  expect(addresses.map((address) => address.replace(/\?.*/, "")).toSorted()).toEqual(
    [
      ...files.map(([path]) => path),
      "/api/snapshot",
      ...parts.map((part) => `/engineering/${part}.json`),
    ].toSorted(),
  );
});

describe("another look", () => {
  beforeEach(() => PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "orbit" })));

  test.each([
    "/",
    "/?range=30d",
    "/providers",
    "/openai",
    "/openai/api",
    "/platforms/aws",
    "/engineering",
    "/data",
    "/about",
    "/privacy",
    "/nowhere",
  ])("shows on %s as soon as the settings name it", async (path) => {
    expect(lookOf(await read(path))).toEqual(["two", "two", "two", "two"]);
    expect(await PAGES.get(FALLBACKS_KEY)).toBeNull();
  });

  test("leaves a page alone that is open already", async () => {
    const page = await read("/", { headers: { "Page-Style": "/assets/one.css" } });
    expect(lookOf(page)).toEqual(["one", "one", "one", "one"]);
  });
});

describe("the time zone", () => {
  const cf = { timezone: "Asia/Tokyo" } as RequestInitCfProperties;

  test("is the one the browser names, and before that the one of its address", async () => {
    expect(await read("/", { cf })).toContain("Friday, December 18 · 3:31 AM GMT+9");
    const headers = { "Time-Zone": "America/New_York" };
    expect(await read("/", { cf, headers })).toContain("Thursday, December 17 · 1:31 PM EST");
  });

  test("is UTC when neither is a zone", async () => {
    const headers = { "Time-Zone": "Mars/Olympus" };
    expect(await read("/", { headers })).toContain("Thursday, December 17 · 6:31 PM UTC");
  });
});

describe("when something can't be read", () => {
  const ALL_UNKNOWN = /No provider\s+<span[^>]*>reports normal operation\.</;

  test.each([
    ["missing", null],
    ["broken", "{"],
    ["of another form", '{"catalog": {}}'],
  ])("page data that is %s leaves every state Unknown", async (_, value) => {
    vi.spyOn(console, "warn").mockReturnValue();
    vi.spyOn(console, "error").mockReturnValue();
    if (value === null) await PAGES.delete(BOARD_KEY);
    else await PAGES.put(BOARD_KEY, value);
    const response = await visit();
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(ALL_UNKNOWN);
  });

  test("a reading that has gone stale is Unknown too", async () => {
    vi.setSystemTime(READER.now.getTime() + 16 * 60_000);
    expect(await read()).toMatch(ALL_UNKNOWN);
  });

  test.each([
    ["missing", null],
    ["empty", ""],
    ["broken", "{"],
    ["without a name", "{}"],
    ["unknown", '{"look": "constructor"}'],
  ])(
    "a look that is %s gives way to the first one, and leaves its time and a line in the log",
    async (_, value) => {
      const lines = [
        vi.spyOn(console, "warn").mockReturnValue(),
        vi.spyOn(console, "error").mockReturnValue(),
      ];
      if (value === null) await PAGES.delete(SETTINGS_KEY);
      else await PAGES.put(SETTINGS_KEY, value);
      expect(lookOf(await read())).toEqual(["one", "one", "one", "one"]);
      expect(lines.flatMap(({ mock }) => mock.calls)).toHaveLength(1);
      expect(await PAGES.get(FALLBACKS_KEY, "json")).toEqual([READER.now.toISOString()]);
    },
  );

  test("an unknown look gives way to the first one at every address, and leaves one time", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    const pages = ["/nowhere", ...pathsOf(SEED_CATALOG), "/?range=7d", "/assets/gone.css"];
    const files = ["/robots.txt", "/sitemap.xml", "/badge.svg", "/api/incidents"];
    const answers = async () => {
      const all: [path: string, status: number, text: string][] = [];
      for (const path of [...pages, ...files, "/engineering/runs.json"]) {
        const response = await visit(path);
        all.push([path, response.status, await response.text()]);
      }
      return all;
    };
    const known = await answers();
    await PAGES.put(SETTINGS_KEY, '{"look": "constructor"}');
    expect(await answers()).toEqual(known);
    expect(await PAGES.get(FALLBACKS_KEY, "json")).toEqual([READER.now.toISOString()]);
  });

  test("a look that stays away leaves one time an hour, and the last ten stay", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    await PAGES.delete(SETTINGS_KEY);
    const hour = (count: number) =>
      new Date(READER.now.getTime() + count * 3_600_000).toISOString();
    const earlier = Array.from({ length: 10 }, (_, index) => hour(-1 - index));
    await PAGES.put(FALLBACKS_KEY, JSON.stringify(earlier));
    for (const count of [0, 0.99]) {
      vi.setSystemTime(hour(count));
      await visit();
      const times = await PAGES.get(FALLBACKS_KEY, "json");
      expect(times).toEqual([hour(0), ...earlier.slice(0, 9)]);
    }
  });

  test("a store that is away leaves the page standing", async () => {
    const lines = vi.spyOn(console, "error").mockReturnValue();
    const away = { get: () => Promise.reject(new Error("The store is away.")) };
    const response = await visit("/", undefined, away as unknown as KVNamespace);
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(ALL_UNKNOWN);
    expect(lines).toHaveBeenCalledTimes(3);
  });
});

test("an address without a page says so", async () => {
  for (const path of [
    "/nowhere",
    "/assets.json",
    "/build.json",
    "/openai/nothing",
    "/platforms",
    "/contacts",
    "/a/b/c",
  ]) {
    const response = await visit(path);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Page not found");
  }
});
