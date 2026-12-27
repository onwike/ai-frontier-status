import { afterAll, afterEach, beforeAll, expect, inject, test } from "vitest";
import { READER } from "../pages/sample.ts";
import { dataFor, scenarios } from "../pages/scenarios.ts";
import { layoutFaults } from "./layout.ts";
import { scan, spacingFaults } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  const settings = { look: inject("look") };
  site = await openSite({ data: dataFor("cascade"), settings, now: READER.now });
});
afterEach(() => site.leave());
afterAll(() => site.close());

test.each(Object.keys(scenarios))(
  "a scan finds no fault on the Live board, %s, at any width in either theme",
  async (scenario) => {
    site.content.data = dataFor(scenario);
    const { page, problems } = await site.visit({ reducedMotion: "reduce" });
    expect([...(await scan(page)), ...problems]).toEqual([]);
  },
);

test("the page still fits when a reader spaces the text out", async () => {
  site.content.data = dataFor("cascade");
  const { page } = await site.visit({ reducedMotion: "reduce" });
  expect(await spacingFaults(page)).toEqual([]);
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
