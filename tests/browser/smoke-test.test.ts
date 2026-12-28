import { afterAll, beforeAll, beforeEach, expect, inject, test } from "vitest";
import { noData } from "../../src/pages/data.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { drawCards } from "../../tools/draw-cards.ts";
import { smokeTest } from "../../tools/smoke-test.ts";
import { dataFor } from "../pages/scenarios.ts";
import type { Content } from "./server.ts";
import { openSite, type Site } from "./visit.ts";

const CONTACT = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy-Report-Only": "default-src 'self'",
  "Referrer-Policy": "same-origin",
};

let site: Site;
beforeAll(async () => {
  site = await openSite({
    data: dataFor("cascade"),
    settings: { look: inject("look") },
    contact: () => new Response("<p>One part</p>", { headers: CONTACT }),
  });
  await drawCards(site.folder);
});
beforeEach(() => {
  site.content.data = dataFor("cascade", new Date());
});
afterAll(() => site.close());

type Change = NonNullable<Content["change"]>;

/** Runs the smoke test on the site, whose answers change on their way out. */
function tested(change: Change) {
  site.content.change = change;
  return smokeTest(site.url, site.browser);
}
const asDeployed: Change = (answer) => answer;

test("a site passes when everything works, on each of its pages", async () => {
  const visited = new Set<string>();
  const { passed, lines } = await tested((answer, path) => {
    visited.add(path);
    return answer;
  });
  expect(lines.filter((line) => !line.startsWith("ok: "))).toEqual([]);
  expect(passed).toBe(true);
  expect([...visited]).toEqual(expect.arrayContaining(pathsOf(SEED_CATALOG)));
});

test("a site fails when its last poll is too old", async () => {
  site.content.data = dataFor("cascade", new Date(Date.now() - 20 * 60_000));
  const { passed, lines } = await tested(asDeployed);
  expect(lines.at(-1)).toContain("The last poll finished at ");
  expect(passed).toBe(false);
});

test("a site fails before its first poll", async () => {
  site.content.data = noData(SEED_CATALOG, new Date());
  const { passed, lines } = await tested(asDeployed);
  expect(lines.at(-1)).toContain("/incidents answers 503, as it does before the first poll.");
  expect(passed).toBe(false);
});

const without =
  (header: string): Change =>
  ({ body, status, headers }) => {
    headers.delete(header);
    return new Response(body, { status, headers });
  };
const answering =
  (status: number): Change =>
  ({ headers }) =>
    new Response("Nothing", { status, headers });
const replacing =
  (part: string | RegExp, other: string): Change =>
  async (answer) =>
    new Response((await answer.text()).replace(part, other), answer);
const adding = (markup: string) => replacing("</body>", `${markup}</body>`);

test.each<[fault: string, path: string, change: Change]>([
  ['/sitemap.xml" is missing.', "/robots.txt", replacing(/Sitemap: .+/, "")],
  [
    "/badge.svg has Content-Security-Policy: nothing",
    "/badge.svg",
    without("Content-Security-Policy"),
  ],
  ["The state is missing.", "/badge.svg", replacing(/<title>.+<\/title>/, "")],
  ["/api/incidents has Content-Type: nothing", "/api/incidents", without("Content-Type")],
  [
    "The count of open incidents is 0.",
    "/api/incidents",
    replacing(/"open_count":\d+/, '"open_count":0'),
  ],
  ["No poll has finished.", "/api/incidents", replacing(/"polled_at":"[^"]+"/, '"polled_at":null')],
  ["/openai/realtime-api?range=7d answers 302.", "/openai/realtime-api", answering(302)],
  [
    "/openai/realtime-api?range=7d has Referrer-Policy: nothing",
    "/openai/realtime-api",
    without("Referrer-Policy"),
  ],
  ["/nowhere answers 200.", "/nowhere", answering(200)],
  ["/nowhere has Referrer-Policy: nothing", "/nowhere", without("Referrer-Policy")],
  ["The sitemap lists no page.", "/sitemap.xml", replacing(/<loc>.+<\/loc>/, "")],
  ["/openai answers 500.", "/openai", answering(500)],
  ["/openai has Referrer-Policy: nothing", "/openai", without("Referrer-Policy")],
  ["/openai names nothing as its address.", "/openai", replacing('rel="canonical"', "")],
  ["/openai has no footer.", "/openai", replacing("<footer", "<div")],
  ['/openai logs "Failed to load', "/openai", adding('<script src="/assets/none.js"></script>')],
  ['/openai logs "Applying inline style', "/openai", adding("<style>p { }</style>")],
  ['"thrown"', "/openai", adding('<script>throw "thrown"</script>')],
  ["/openai names no picture.", "/openai", replacing("og:image", "")],
  [".png answers 404.", ".png", answering(404)],
  [".png has Content-Type: nothing", ".png", without("Content-Type")],
])("a site fails with the line: %s", async (fault, path, change) => {
  const onePage = replacing(/<loc>.+<\/loc>/s, `<loc>${site.url}/openai</loc>`);
  const { passed, lines } = await tested((answer, at) => {
    if (at.endsWith(path)) return change(answer, at);
    return at === "/sitemap.xml" ? onePage(answer, at) : answer;
  });
  expect(lines.at(-1)).toContain(fault);
  expect(passed).toBe(false);
});
