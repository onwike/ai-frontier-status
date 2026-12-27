import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SETTINGS_KEY } from "../../src/site/content.ts";
import site from "../../src/site/index.ts";
import config from "../../wrangler.site.jsonc?raw";

const { PAGES } = env as unknown as { PAGES: KVNamespace };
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
let answer: (() => Response) | null;
const contact = (give: () => Response) => ({
  fetch: (request: Request) =>
    new Promise<Response>((resolve) => {
      received.push(request);
      resolve(give());
    }),
});

const visit = (path: string, init?: RequestInit) =>
  site.fetch(
    new Request(`https://status.example.com${path}`, init) as never,
    {
      PAGES,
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
    expect(received.map(({ headers }) => headers.get("Look"))).toEqual(["chart", "orbit", "chart"]);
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

test("an address below it belongs to the contact Worker alone", async () => {
  answer = () => markup("<li>One row</li>", 201);
  for (const response of [await visit("/contact/rows?of=today"), await send("/contact/rows")]) {
    expect([response.status, await response.text()]).toEqual([201, "<li>One row</li>"]);
  }
  expect(received.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
    "GET /contact/rows",
    "POST /contact/rows",
  ]);
});

test("no other address reaches the contact Worker", async () => {
  const responses = [await visit("/contacts"), await send("/contacts"), await send("/about")];
  expect(responses.map(({ status }) => status)).toEqual([404, 405, 405]);
  expect(received).toEqual([]);
});

describe.each([
  ["without a contact Worker", null],
  ["when the contact Worker fails", () => new Response(null, { status: 500 })],
  [
    "when the contact Worker breaks off",
    () => {
      throw new Error("no connection");
    },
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
