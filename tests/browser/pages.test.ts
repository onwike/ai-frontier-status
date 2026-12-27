import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, test } from "vitest";
import { READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { scan, spacingFaults } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite({ data: dataFor("cascade"), settings: { look: inject("look") } });
});
beforeEach(() => {
  site.content.now = READER.now;
  site.content.data = dataFor("cascade");
});
afterEach(() => site.leave());
afterAll(() => site.close());

test.each([
  ["/providers", "cascade"],
  ["/openai", "cascade"],
  ["/openai", "empty"],
  ["/cohere", "outage"],
  ["/deepseek", "stale"],
  ["/openai/api", "limited"],
  ["/anthropic", "past"],
  ["/meta/muse", "quiet"],
  ["/platforms/cloudflare", "cascade"],
  ["/data", "quiet"],
  ["/about", "quiet"],
  ["/nowhere", "quiet"],
])("a scan finds no fault on %s, %s, at any width in either theme", async (path, scenario) => {
  site.content.data = dataFor(scenario);
  const { page, problems } = await site.visit({ path, reducedMotion: "reduce" });
  for (const summary of await page.locator("main details:not(.behind) summary").all()) {
    await summary.click();
  }
  // Chrome itself reports the answer to an address without a page.
  const others = problems.filter((problem) => path !== "/nowhere" || !problem.includes("404"));
  expect([...(await scan(page)), ...others]).toEqual([]);
});

test.each(["/providers", "/openai", "/platforms/cloudflare", "/data", "/about"])(
  "%s still fits when a reader spaces the text out",
  async (path) => {
    const { page } = await site.visit({ path, reducedMotion: "reduce" });
    expect(await spacingFaults(page)).toEqual([]);
  },
);

describe("the page of a provider", () => {
  test("goes round the probe results with the arrow keys, and keeps the open one", async () => {
    const { page } = await site.visit({ path: "/openai" });
    const tab = (name: string) => page.getByRole("tab", { name });
    const panel = page.getByRole("tabpanel");
    expect(await panel.innerText()).toContain(
      "Reachability: the public endpoint answers normally.",
    );
    await tab("Reachability").focus();
    await page.keyboard.press("ArrowLeft");
    expect(await tab("Down").getAttribute("aria-selected")).toBe("true");
    expect(await tab("Down").evaluate((one) => one === document.activeElement)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const authenticated = "Authenticated: the provider serves this endpoint to signed-in users.";
    expect(await panel.innerText()).toContain(authenticated);
    await page.keyboard.press("End");
    expect(await tab("Down").getAttribute("tabindex")).toBe("0");
    await tab("Restricted").click();
    site.content.now = new Date(READER.now.getTime() + 61_000);
    await page.clock.runFor(61_000);
    await expect.poll(() => page.locator("[data-ago]").textContent()).toMatch(/^1\d\d s ago$/);
    expect(await tab("Restricted").getAttribute("aria-selected")).toBe("true");
    expect(await panel.count()).toBe(1);
  });

  test("reads the checks one by one", async () => {
    const { page } = await site.visit({ path: "/openai" });
    const reading = page.locator("figcaption p");
    expect(await reading.innerText()).toBe("1:30 PM to 1:31 PM: 215 ms");
    await page.getByRole("button", { name: "Earlier check" }).click();
    const before = await reading.innerText();
    expect(before).toMatch(/^1:15 PM to 1:30 PM: \d+ ms$/);
    await expect.poll(() => page.locator("[data-status]").textContent()).toBe(before);
  });

  test("opens an incident, and leaves it open when another one comes in", async () => {
    site.content.data = dataFor("past");
    const { page } = await site.visit({ path: "/anthropic" });
    const incidents = page.locator(".incident");
    const update = page.getByText("Cause found and a fix is rolling out.");
    expect(await update.isVisible()).toBe(false);
    await page.getByText("Elevated errors on the Claude API").click();
    expect(await update.isVisible()).toBe(true);
    const { incidents: known, ...rest } = dataFor("past");
    const openedAt = new Date(READER.now.getTime() - 60_000).toISOString();
    const newest = { reference: "anthropic/claude-ai", openedAt, closedAt: null };
    site.content.data = { ...rest, incidents: [{ ...newest, worst: "Down" }, ...known] };
    site.content.now = new Date(READER.now.getTime() + 61_000);
    await page.clock.runFor(61_000);
    await expect.poll(() => incidents.first().textContent()).toContain("Outage");
    expect(await update.isVisible()).toBe(true);
    expect(await page.locator(".incident [open]").count()).toBe(1);
  });

  test("shows everything without the script", async () => {
    const { page } = await site.visit({ path: "/openai", javaScriptEnabled: false });
    const words = await page.locator("main").innerText();
    for (const line of ["Reachability: ", "Authenticated: ", "Restricted: ", "Down: "]) {
      expect(words).toContain(line);
    }
    expect(await page.getByRole("tab").count()).toBe(0);
  });
});

test("a link on the page about the data leads to its heading, below the bar", async () => {
  const { page } = await site.visit({ path: "/data", viewport: { width: 1280, height: 700 } });
  await page.getByRole("link", { name: "Figures" }).click();
  const heading = await page.getByRole("heading", { name: "Figures" }).boundingBox();
  const bar = await page.getByRole("banner").boundingBox();
  expect(heading?.y).toBeGreaterThan(bar?.height ?? Infinity);
  expect(heading?.y).toBeLessThan(700);
});

test("an address without a page keeps quiet about the connection, and offers the search", async () => {
  const { page } = await site.visit({ path: "/nowhere", timezoneId: "Asia/Tokyo" });
  await page.waitForLoadState("networkidle");
  expect(await page.locator("[data-lost]").isVisible()).toBe(false);
  await page.locator("main").getByRole("button", { name: "Search providers and pages" }).click();
  expect(await page.getByRole("dialog").isVisible()).toBe(true);
});
