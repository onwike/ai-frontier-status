import axe from "axe-core";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { READER } from "../pages/sample.ts";
import { scenarios } from "../pages/scenarios.ts";
import { layoutFaults } from "./layout.ts";
import { openSite, type Site } from "./visit.ts";

const WIDTHS = [320, 390, 1280];
const THEMES = ["light", "dark"] as const;
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** The spacing that a reader may set, as the accessibility guidelines name it. */
const SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`;

let site: Site;
beforeAll(async () => {
  site = await openSite({ data: dataFor("cascade"), settings: { look: "chart" }, now: READER.now });
});
afterAll(() => site.close());

function dataFor(scenario: string) {
  const make = scenarios[scenario];
  if (make === undefined) throw new Error(`There is no scenario ${scenario}.`);
  return make(READER.now);
}

async function violations(page: Page): Promise<string[]> {
  await page.evaluate(axe.source);
  const found = await page.evaluate(async (values) => {
    const { axe: scan } = window as unknown as { axe: typeof axe };
    return (await scan.run(document, { runOnly: { type: "tag", values } })).violations;
  }, RULES);
  return found.flatMap(({ id, help, nodes }) =>
    nodes.map(({ html }) => `${id}: ${help}: ${html.slice(0, 160)}`),
  );
}

test.each(Object.keys(scenarios))(
  "a scan finds no fault on the Live board, %s, at any width in either theme",
  async (scenario) => {
    site.content.data = dataFor(scenario);
    const { page, problems } = await site.visit({ reducedMotion: "reduce" });
    const faults: string[] = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of THEMES) {
        await page.emulateMedia({ colorScheme });
        const found = await violations(page);
        if (colorScheme === "light") found.push(...(await layoutFaults(page)));
        faults.push(...found.map((fault) => `${String(width)} ${colorScheme}: ${fault}`));
      }
    }
    expect([...problems, ...faults]).toEqual([]);
  },
);

test("the page still fits when a reader spaces the text out", async () => {
  site.content.data = dataFor("cascade");
  for (const width of WIDTHS) {
    const { page } = await site.visit({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    await page.evaluate((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      document.adoptedStyleSheets = [sheet];
      return document.fonts.ready.then(() => dispatchEvent(new Event("resize")));
    }, SPACING);
    expect(await layoutFaults(page)).toEqual([]);
    await page.context().close();
  }
});

test("nothing moves for a reader who asked for less motion, until that reader wants it to", async () => {
  site.content.data = dataFor("cascade");
  const { page } = await site.visit({ reducedMotion: "reduce" });
  const moving = () => page.evaluate(() => document.getAnimations().length);
  const dots = page.locator(".packet").first();
  expect(await moving()).toBe(0);
  expect(await dots.isVisible()).toBe(false);
  const pause = page.getByRole("button", { name: "Pause motion" });
  expect(await pause.getAttribute("aria-pressed")).toBe("true");
  await pause.click();
  expect(await pause.getAttribute("aria-pressed")).toBe("false");
  expect(await moving()).toBeGreaterThan(0);
  await page.reload();
  expect(await pause.getAttribute("aria-pressed")).toBe("false");
});

test("the states keep their patterns in forced colours", async () => {
  site.content.data = dataFor("cascade");
  const { page, problems } = await site.visit({ forcedColors: "active", reducedMotion: "reduce" });
  const fill = await page
    .locator(".strip rect.degraded")
    .first()
    .evaluate((mark) => getComputedStyle(mark).fill);
  expect(fill).toBe("rgb(152, 86, 0)");
  expect([...problems, ...(await layoutFaults(page))]).toEqual([]);
});
