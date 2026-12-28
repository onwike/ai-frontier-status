import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, inject, test } from "vitest";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { records } from "../pages/records.ts";
import { READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { scan, WIDTHS } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  const settings = { look: inject("look") };
  site = await openSite({
    data: dataFor("cascade"),
    settings,
    now: READER.now,
    records: records(),
  });
});
afterEach(() => site.leave());
afterAll(() => site.close());

test.each(pathsOf(SEED_CATALOG))(
  "a scan finds no fault on %s, on a phone or a desk",
  async (path) => {
    const { page, problems } = await site.visit({ path, reducedMotion: "reduce" });
    expect([...(await scan(page, [390, 1280])), ...problems]).toEqual([]);
  },
);

const press = (page: Page, name: string | RegExp) =>
  page
    .getByRole("button", { name, exact: typeof name === "string" })
    .first()
    .click();
const search = async (page: Page, words: string) => {
  await press(page, "Search providers and pages");
  await page.locator("[data-query]").fill(words);
};

/** One look has the providers on a map, where each one opens like a platform. */
const ON_MAP = inject("look") === "orbit";

/** Parts that only a click shows, with the widths at which a reader can open them. */
test.each<readonly [string, string, readonly number[], (page: Page) => Promise<unknown>]>([
  ["the search with results", "/", WIDTHS, (page) => search(page, "openai")],
  ["the search without a result", "/", WIDTHS, (page) => search(page, "nobody")],
  ["the menu", "/", [320, 390], (page) => press(page, "Menu")],
  ["what a platform reaches", "/", WIDTHS, (page) => press(page, /^Cloudflare/)],
  ...(ON_MAP
    ? [["what a provider depends on", "/", WIDTHS, (page: Page) => press(page, /^OpenAI/)] as const]
    : []),
  [
    "the word about a lost connection",
    "/",
    WIDTHS,
    (page) => page.evaluate("document.documentElement.classList.add('lost')"),
  ],
  ...["Authenticated", "Restricted", "Down"].map(
    (name) =>
      [
        `the probe result ${name}`,
        "/openai",
        WIDTHS,
        (page: Page) => page.getByRole("tab", { name }).click(),
      ] as const,
  ),
])("a scan finds no fault on %s", async (_, path, widths, open) => {
  const viewport = { width: widths[0] ?? 0, height: 900 };
  const { page, problems } = await site.visit({ path, viewport, reducedMotion: "reduce" });
  await open(page);
  expect([...(await scan(page, widths)), ...problems]).toEqual([]);
});
