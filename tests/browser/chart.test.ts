import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite({ data: dataFor("cascade"), settings: { look: "chart" }, now: READER.now });
});
afterEach(() => site.leave());
afterAll(() => site.close());

test("the platforms stay where they are when the filter takes rows away", async () => {
  const { page } = await site.visit();
  const height = async () => (await page.locator(".platforms").boundingBox())?.height;
  const before = await height();
  await page.getByRole("button", { name: "Issues only" }).click();
  expect(await page.locator(".row:visible").count()).toBe(3);
  expect(await height()).toBe(before);
});

test("the wires lead to the rows wherever they are", async () => {
  const { page } = await site.visit();
  await page.getByRole("button", { name: "Issues only" }).click();
  const misses = await page.evaluate(() => {
    const middle = (box: DOMRect) => box.top + box.height / 2;
    return [...document.querySelectorAll("[data-end]")].flatMap((end) => {
      const id = end.getAttribute("data-end") ?? "";
      const row = document.querySelector(`[data-node="${id}"]`);
      if (row === null || !row.checkVisibility()) return end.checkVisibility() ? [id] : [];
      const gap = middle(end.getBoundingClientRect()) - middle(row.getBoundingClientRect());
      return Math.abs(gap) > 1 ? [`${id} ${String(gap)}`] : [];
    });
  });
  expect(misses).toEqual([]);
});

test("the time of a provider's last change stands in one line, apart from the strip", async () => {
  const { page } = await site.visit({ viewport: { width: 1280, height: 900 } });
  // No date is wider than one in May.
  const ended = { openai: "2026-05-28T16:00:00Z" };
  site.content.data = { ...dataFor("quiet"), ended };
  await page.reload();
  const line = await page
    .locator(".change", { hasText: "Changed May 28, 12:00 PM" })
    .evaluate((change) => {
      const text = document.createRange();
      text.selectNodeContents(change);
      const strip = change.closest(".row")?.querySelector(".trace")?.getBoundingClientRect();
      return {
        lines: text.getClientRects().length,
        room: (strip?.left ?? 0) - text.getBoundingClientRect().right,
      };
    });
  site.content.data = dataFor("cascade");
  expect(line.lines).toBe(1);
  expect(line.room).toBeGreaterThan(0);
});

test("Clear goes to the filter when the filter has taken the provider away", async () => {
  const { page } = await site.visit();
  const issuesOnly = page.getByRole("button", { name: "Issues only" });
  await page.getByRole("button", { name: /^Anthropic/ }).click();
  await issuesOnly.click();
  await page.getByRole("button", { name: "Clear" }).click();
  expect(await issuesOnly.evaluate((key) => key === document.activeElement)).toBe(true);
});

test.each([
  [1280, 4, 1],
  [1024, 4, 4],
  [390, 2, 2],
])(
  "at %i px the probe's figures stand %i in a row, and the providers beside the page %i",
  async (width, figures, providers) => {
    const { page } = await site.visit({ path: "/openai", viewport: { width, height: 900 } });
    const inFirstRow = (selector: string) =>
      page.locator(selector).evaluateAll((all) => {
        const tops = all.map((one) => one.getBoundingClientRect().top);
        return tops.filter((top) => top === tops[0]).length;
      });
    expect(await inFirstRow(".figures-row > *")).toBe(figures);
    expect(await inFirstRow(".siblings li")).toBe(providers);
  },
);
