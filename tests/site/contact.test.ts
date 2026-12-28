import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SETTINGS_KEY } from "../../src/site/content.ts";
import site from "../../src/site/index.ts";
import config from "../../wrangler.site.jsonc?raw";

const { PAGES, SNAPSHOTS } = env as unknown as { PAGES: KVNamespace; SNAPSHOTS: R2Bucket };
const filesOf = (look: string) => ({
  style: `/assets/${look}.css`,
  font: `/assets/${look}.woff2`,
  icon: `/assets/${look}.svg`,
  script: `/assets/${look}.js`,
});
const ASSETS = {
  fetch: () => Promise.resolve(Response.json({ chart: filesOf("one"), orbit: filesOf("two") })),
} as unknown as Fetcher;

/** What the contact Worker gets, and what it answers. Null leaves the site without one. */
let received: Request[];
type Answer = (request: Request) => Response | Promise<Response>;
let answer: Answer | null;
const contact = (give: Answer) => ({
  fetch: (request: Request) =>
    new Promise<Response>((resolve) => {
      received.push(request);
      resolve(give(request));
    }),
});

const visit = (path: string, init?: RequestInit) =>
  site.fetch(
    new Request(`https://status.example.com${path}`, init) as never,
    {
      PAGES,
      SNAPSHOTS,
      ASSETS,
      ORIGIN: "https://status.example.com",
      ROBOTS: "all",
      ...(answer && { CONTACT: contact(answer) as unknown as Fetcher }),
    },
    createExecutionContext(),
  );
const send = (path: string, headers = {}) =>
  visit(path, { method: "POST", body: "one message", headers });
const markup = (text: string, status = 200, headers = {}) =>
  new Response(text, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });

beforeEach(async () => {
  received = [];
  answer = () => markup("<p>One part</p>");
  await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "chart" }));
});
afterEach(() => vi.restoreAllMocks());

test("the configuration binds the contact Worker", () => {
  expect(config).toContain('{ "binding": "CONTACT", "service": "ai-frontier-status-contact" }');
});

describe("the page about contact", () => {
  test("holds what the contact Worker answers, with its status and its headers on top", async () => {
    answer = () => markup("<p>One part</p>", 422, { "Cache-Control": "no-store" });
    const [response, other] = [await visit("/contact"), await visit("/about")];
    expect(response.status).toBe(422);
    expect(Object.fromEntries(response.headers)).toEqual({
      ...Object.fromEntries(other.headers),
      "cache-control": "no-store",
    });
    const page = await response.text();
    expect(page).toContain("<title>AI Frontier Status: Contact</title>");
    expect(page).toMatch(/<div class="contact" data-kept>\s*<p>One part<\/p>\s*<\/div>/);
  });

  test("names its look to the contact Worker, whatever the visitor's request says", async () => {
    const styled = async (headers = {}) =>
      /assets\/(\w+)\.css/.exec(await (await visit("/contact", { headers })).text())?.[1];
    expect(await styled({ Look: "other" })).toBe("one");
    await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "orbit" }));
    expect(await styled()).toBe("two");
    expect(await styled({ "Page-Style": "/assets/one.css" })).toBe("one");
    vi.spyOn(console, "warn").mockReturnValue();
    await PAGES.put(SETTINGS_KEY, JSON.stringify({ look: "unknown" }));
    expect(await styled()).toBe("one");
    expect(received.map(({ headers }) => headers.get("Look"))).toEqual([
      "chart",
      "orbit",
      "chart",
      "chart",
    ]);
  });

  test("hands a message on as it came", async () => {
    const headers = { "Content-Type": "text/plain", Accept: "application/json" };
    expect(await (await send("/contact", headers)).text()).toContain("<p>One part</p>");
    const [request] = received;
    expect([request?.method, request?.url]).toEqual(["POST", "https://status.example.com/contact"]);
    expect(await request?.text()).toBe("one message");
    expect(Object.fromEntries(request?.headers ?? [])).toMatchObject({
      "content-type": "text/plain",
      accept: "application/json",
    });
  });

  test.each([
    ["accepted", 200],
    ["turned away", 400],
  ])("passes an answer without markup on when a message is %s", async (_, status) => {
    answer = () => Response.json({ one: "answer" }, { status });
    const response = await send("/contact");
    expect([response.status, await response.json()]).toEqual([status, { one: "answer" }]);
  });
});

test.each(["/contact", "/contact/rows"])(
  "an answer from %s without a page has the headers of every answer below its own",
  async (path) => {
    const own = { "content-type": "application/json", "referrer-policy": "same-origin" };
    answer = () => new Response("{}", { headers: own });
    const { headers } = await send(path);
    expect(Object.fromEntries(headers)).toEqual({
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
      "cross-origin-opener-policy": "same-origin",
      ...own,
    });
  },
);

test("an address below it belongs to the contact Worker alone", async () => {
  answer = () => markup("<li>One row</li>", 201);
  const headers = { Look: "other" };
  for (const response of [
    await visit("/contact/rows?of=today", { headers }),
    await send("/contact/rows", headers),
  ]) {
    expect([response.status, await response.text()]).toEqual([201, "<li>One row</li>"]);
  }
  expect(received.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
    "GET /contact/rows",
    "POST /contact/rows",
  ]);
  expect(received.map((request) => request.headers.get("Look"))).toEqual(["", ""]);
});

test("no other address reaches the contact Worker", async () => {
  const responses = [await visit("/contacts"), await send("/contacts"), await send("/about")];
  expect(responses.map(({ status }) => status)).toEqual([404, 405, 405]);
  expect(received).toEqual([]);
});

test.each([
  ["the page", "GET", "/contact", 5_000, 200],
  ["the Engineering page", "GET", "/engineering", 1_000, 200],
  ["a message", "POST", "/contact", 25_000, 503],
  ["an address below it", "GET", "/contact/rows", 5_000, 503],
])("%s waits only so long for an answer", async (_, method, path, limit, status) => {
  vi.spyOn(console, "error").mockReturnValue();
  const soon = AbortSignal.timeout.bind(AbortSignal, 1);
  const limits = vi.spyOn(AbortSignal, "timeout").mockImplementation(soon).mock.calls;
  answer = ({ signal }) =>
    new Promise((__, reject) => {
      signal.addEventListener("abort", () => {
        reject(signal.reason as Error);
      });
    });
  expect((await visit(path, { method })).status).toBe(status);
  expect(limits).toEqual([[limit]]);
});

describe("the Engineering page", () => {
  const LINK = '<a href="/contact#pipeline">Contact pipeline</a>';
  const visited = async () => {
    const response = await visit("/engineering");
    return [response.status, (await response.text()).includes(LINK)];
  };

  test("leads to the requests as soon as the contact Worker has one to show", async () => {
    answer = () => markup("<section>One request</section>");
    expect(await visited()).toEqual([200, true]);
    expect(received.map(({ method, url }) => [method, url])).toEqual([
      ["GET", "https://status.example.com/contact/pipeline"],
    ]);
  });

  test.each<[string, Answer | null, number]>([
    ["no request to show", () => markup(""), 0],
    ["no words in the answer", () => markup("\n"), 0],
    ["no such view", () => markup("Not found", 404), 0],
    ["no markup", () => new Response(broken()), 0],
    ["a fault", () => markup("", 500), 1],
    ["no binding", null, 0],
  ])("has no link while there's %s", async (_, given, lines) => {
    const log = vi.spyOn(console, "error").mockReturnValue().mock.calls;
    answer = given;
    expect(await visited()).toEqual([200, false]);
    const said = log.filter(([line]) => line === "The contact Worker has no answer.");
    expect(said).toHaveLength(lines);
  });
});

/** Markup that breaks off after its first words. */
const broken = () => {
  const words = [new TextEncoder().encode("<p>One")];
  return new ReadableStream({
    pull(controller) {
      const next = words.pop();
      if (next === undefined) controller.error(new Error("connection lost"));
      else controller.enqueue(next);
    },
  });
};

describe.each([
  ["without a contact Worker", null],
  ["when the contact Worker fails", () => new Response(null, { status: 500 })],
  [
    "when the contact Worker breaks off",
    () => {
      throw new Error("no connection");
    },
  ],
  [
    "when the contact Worker's answer breaks off",
    () => new Response(broken(), { headers: { "Content-Type": "text/html; charset=utf-8" } }),
  ],
])("%s", (_, given) => {
  const LINE = "The contact form can’t load right now. Try again in a few minutes.";
  let log: unknown[][];
  beforeEach(() => {
    answer = given;
    log = vi.spyOn(console, "error").mockReturnValue().mock.calls;
  });

  test("the page says so in one line, and leaves a line in the log", async () => {
    const response = await visit("/contact");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Security-Policy-Report-Only")).toContain("default-src");
    expect(await response.text()).toContain(LINE);
    expect(log).toHaveLength(1);
  });

  test("a message gets the same page, and an address below it nothing", async () => {
    const sent = await send("/contact");
    expect([sent.status, (await sent.text()).includes(LINE)]).toEqual([503, true]);
    const below = await send("/contact/rows");
    expect([below.status, await below.text()]).toEqual([503, ""]);
  });
});
