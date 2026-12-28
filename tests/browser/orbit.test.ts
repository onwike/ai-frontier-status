import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { records } from "../pages/records.ts";
import { at, READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { layoutFaults } from "./layout.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite({ data: dataFor("cascade"), settings: { look: "orbit" }, now: READER.now });
});
beforeEach(() => {
  site.content.data = dataFor("cascade");
});
afterEach(() => site.leave());
afterAll(() => site.close());

/** The same providers over and over under other names, until there are enough. */
function withProviders(count: number): PageData {
  const data = dataFor("cascade");
  const providers = [0, 1, 2, 3]
    .flatMap((round) =>
      data.catalog.providers.map((provider) =>
        round === 0 ? provider : { ...provider, id: `${provider.id}-${String(round)}` },
      ),
    )
    .slice(0, count);
  return { ...data, catalog: { ...data.catalog, providers } };
}

test.each(["/about", "/contact"])("the end of the title of %s has the accent", async (path) => {
  const { page } = await site.visit({ path });
  const end = page.locator("h1 > span");
  expect(await end.evaluate((one) => getComputedStyle(one).color)).toBe("rgb(47, 68, 192)");
});

test.each([1, 2, 9, 12, 32])(
  "each wire on the map ends below the dots that it joins, with %i providers",
  async (count) => {
    site.content.data = withProviders(count);
    const { page } = await site.visit({ reducedMotion: "reduce" });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const misses = await page.evaluate(() => {
        const isBelow = (id: string, end: DOMPoint) => {
          const dot = document.querySelector(`[data-node="${id}"] .dot`)?.getBoundingClientRect();
          if (dot === undefined) return false;
          const [x, y] = [dot.x + dot.width / 2, dot.y + dot.height / 2];
          return Math.hypot(end.x - x, end.y - y) < dot.width / 2;
        };
        const wires = [...document.querySelectorAll<SVGPathElement>(".wires [data-from][d]")];
        if (wires.length === 0) return ["There are no wires."];
        return wires.flatMap((wire) => {
          const at = (length: number) =>
            wire.getPointAtLength(length).matrixTransform(wire.getScreenCTM() ?? undefined);
          const { from = "", to = "" } = wire.dataset;
          const starts = to === "" || isBelow(to, at(0));
          return starts && isBelow(from, at(wire.getTotalLength())) ? [] : [`${to} to ${from}`];
        });
      });
      expect(misses).toEqual([]);
      if (count <= 12) expect(await layoutFaults(page)).toEqual([]);
    }
  },
);

test.each([390, 768, 1024, 1280])(
  "at %i px the focus goes through the board from top to bottom",
  async (width) => {
    const { page } = await site.visit({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const top = () =>
      page.evaluate(() => {
        const part = document.activeElement?.closest(".board > *");
        return part ? part.getBoundingClientRect().top + scrollY : null;
      });
    const tops: number[] = [];
    await page.getByRole("button", { name: "Search providers and pages" }).focus();
    for (let place = await top(); place !== null; place = await top()) {
      tops.push(place);
      await page.keyboard.press("Tab");
    }
    expect(new Set(tops).size).toBeGreaterThan(3);
    expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  },
);

test("the map names its rings and nodes where there is room, and leaves the names out on a phone", async () => {
  const { page } = await site.visit({ reducedMotion: "reduce" });
  const names = () => page.locator(":is(.ring-name, .label):visible").count();
  expect(await names()).toBe(16);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await names()).toBe(0);
});

test.each([320, 390, 600])(
  "at %i px a node on the map shows its name while it has the focus or is selected",
  async (width) => {
    const viewport = { width, height: 900 };
    const { page } = await site.visit({ viewport, reducedMotion: "reduce" });
    /** The names in view. Each stands whole beside its node, in the map and off its other words. */
    const names = () =>
      page.locator(".map-in").evaluate((map) => {
        map.scrollIntoView({ block: "center" });
        const frame = map.getBoundingClientRect();
        const isAt = (part: Element, x: number, y: number) =>
          document.elementFromPoint(x, y) === part;
        const parts = [...map.querySelectorAll(".pick, .probe-name")].map((part) => {
          const { left, right, top, bottom } = part.getBoundingClientRect();
          return { part, x: (left + right) / 2, y: (top + bottom) / 2 };
        });
        const isClear = parts.every(({ part, x, y }) => isAt(part, x, y));
        return parts.flatMap(({ part, x, y }) => {
          const label = part.querySelector(".label");
          if (!label?.checkVisibility()) return [];
          const { left, right, top, bottom } = label.getBoundingClientRect();
          const isInside =
            left >= frame.left &&
            right <= frame.right &&
            top >= frame.top &&
            bottom <= frame.bottom;
          const isWhole = [left + 3, right - 3].every(
            (end) => isAt(label, end, top + 3) && isAt(label, end, bottom - 3),
          );
          const isBeside = Math.max(left - x, x - right) < 30 && top < y && bottom > y;
          const isFit = isClear && isInside && isWhole && isBeside;
          return [isFit ? label.textContent : `${label.textContent} in the wrong place`];
        });
      });
    const { providers, platforms } = dataFor("cascade").catalog;
    const first = page.locator(".pick").first();
    expect(await names()).toEqual([]);
    await first.focus();
    for (const { name } of [...providers, ...platforms]) {
      expect(await names()).toEqual([name]);
      await page.keyboard.press("Tab");
    }
    await first.click();
    expect(await names()).toEqual(["OpenAI"]);
    await first.click();
    expect(await names()).toEqual([]);
  },
);

test("the nodes on the map keep the colours of their states in forced colours", async () => {
  const { page } = await site.visit({ forcedColors: "active", reducedMotion: "reduce" });
  const colours = (state: string) =>
    page
      .locator(`.node.${state} .dot`)
      .evaluateAll((dots) => [...new Set(dots.map((dot) => getComputedStyle(dot).borderColor))]);
  expect(await colours("degraded")).toEqual(["rgb(152, 86, 0)"]);
  expect(await colours("operational")).toEqual(["rgb(10, 117, 82)"]);
});

test("the dots on the map rest while nobody can see them, and when the reader pauses them", async () => {
  const { page } = await site.visit();
  const rest = () =>
    page.locator(".wires").evaluate((wires) => (wires as SVGSVGElement).animationsPaused());
  await expect.poll(rest).toBe(false);
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await expect.poll(rest).toBe(true);
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  await expect.poll(rest).toBe(false);
  await page.getByRole("button", { name: "Pause motion" }).click();
  expect(await rest()).toBe(true);
});

test.each([
  ["/openai", "openai/chatgpt"],
  ["/openai/chatgpt", "openai/chatgpt"],
  ["/platforms/cloudflare", "cloudflare/network"],
])(
  "the date of each of the last 30 days stays inside the window on %s",
  async (path, reference) => {
    const { page } = await site.visit({ path, reducedMotion: "reduce" });
    const dates = page.locator(".month-dates text");
    const shown = new Set<string>();
    for (let first = 0; first < 10; first += 1) {
      // Dates that are ten days apart all have room.
      const incidents = [first, first + 10, first + 20].map((day) => ({
        reference,
        worst: "Degraded" as const,
        openedAt: new Date(at(9).getTime() - day * 86_400_000).toISOString(),
        closedAt: new Date(at(10).getTime() - day * 86_400_000).toISOString(),
      }));
      site.content.data = { ...dataFor("quiet"), incidents };
      await page.reload();
      for (const text of await dates.allTextContents()) shown.add(text.trim());
      for (const width of [320, 360, 640, 948, 1024, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const outside = await dates.evaluateAll((texts) => {
          return texts.flatMap((text) => {
            const { left, right } = text.getBoundingClientRect();
            return left >= 0 && right <= innerWidth ? [] : [text.textContent.trim()];
          });
        });
        expect(outside, `at ${String(width)} px`).toEqual([]);
      }
    }
    expect(shown.size).toBe(30);
  },
);

test("what a product depends on ends at the edge of its card, alone or beside the components", async () => {
  const { page } = await site.visit({ path: "/google" });
  const [alone, beside] = await page.locator(".product").evaluateAll((cards) =>
    cards.map((card) => {
      const list = card.querySelector(".product-needs")?.getBoundingClientRect();
      return card.getBoundingClientRect().right - (list?.right ?? 0);
    }),
  );
  expect(alone).toBe(beside);
});

test("the page stays where it is while a reader goes through the tabs below the bar", async () => {
  site.content.records = records();
  const viewport = { width: 1280, height: 500 };
  const { page } = await site.visit({ path: "/engineering", viewport, reducedMotion: "reduce" });
  await page.evaluate(() => {
    scrollTo(0, 600);
  });
  const place = () =>
    page.evaluate(() => ({ at: scrollY, end: document.body.scrollHeight - innerHeight }));
  const jumps: number[] = [];
  let before = 600;
  /** A page may only move when it ends above the place where the reader was. */
  const noteJump = async () => {
    const { at, end } = await place();
    if (Math.abs(at - Math.min(before, end)) > 1) jumps.push(at - before);
    before = at;
  };
  const tabs = page.getByRole("tab");
  for (const tab of await tabs.all()) {
    const box = await tab.boundingBox();
    await page.mouse.click((box?.x ?? 0) + 5, (box?.y ?? 0) + 5);
    await noteJump();
    await page.keyboard.press("ArrowRight");
    await noteJump();
  }
  expect(await tabs.first().getAttribute("aria-selected")).toBe("true");
  expect(await tabs.count()).toBeGreaterThan(3);
  expect(jumps).toEqual([]);
});

test("the figures of the engineering page stand three and one beside the title, or below it", async () => {
  site.content.records = records();
  const { page } = await site.visit({ path: "/engineering", reducedMotion: "reduce" });
  const placesAt = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    return page.evaluate(() => {
      const boxOf = (one: Element | null) => one?.getBoundingClientRect() ?? new DOMRect();
      const title = boxOf(document.querySelector(".tracking h1"));
      const figures = [...document.querySelectorAll(".tracking .stats div")].map(boxOf);
      const isBeside = figures.every(({ left }) => left >= title.right);
      const rows = Map.groupBy(figures, ({ top }) => top);
      return { isBeside, rows: [...rows.values()].map(({ length }) => length) };
    });
  };
  expect(await placesAt(1280)).toEqual({ isBeside: true, rows: [3, 1] });
  expect(await placesAt(1024)).toEqual({ isBeside: false, rows: [4] });
});
