import { afterAll, afterEach, beforeAll, expect, inject, test } from "vitest";
import { records } from "../pages/records.ts";
import { at, READER, sample } from "../pages/sample.ts";
import { dataFor, overcome, scenarios } from "../pages/scenarios.ts";
import { layoutFaults, paperFaults } from "./layout.ts";
import { scan, spacingFaults } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  const settings = { look: inject("look") };
  const data = dataFor("cascade");
  site = await openSite({ data, settings, now: READER.now, records: records() });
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

test.each([1280, 390])("at %i px the figures of a row have their names", async (width) => {
  site.content.data = dataFor("cascade");
  const { page } = await site.visit({ viewport: { width, height: 900 } });
  const heard = await page.locator(".row .figures").first().ariaSnapshot();
  expect(heard.replace(/\s*- \w+:/g, "").trim()).toBe(
    "98.86% 24 h availability 186 ms Nominal response",
  );
});

test.each([1280, 1241, 1100, 701])(
  "at %i px the names of a cascade stand apart, however close its times are",
  async (width) => {
    const { page } = await site.visit({ viewport: { width, height: 900 } });
    const close: Record<string, number>[] = [
      { openai: 2, spacexsi: 5, perplexity: 1 },
      { anthropic: 3, spacexsi: 5, perplexity: 4 },
      { openai: 40, spacexsi: 47, perplexity: 56 },
    ];
    for (const reached of close) {
      site.content.data = { ...dataFor("quiet"), cascade: overcome(READER.now, reached) };
      await page.reload();
      expect(await layoutFaults(page)).toEqual([]);
    }
  },
);

test("a scan finds no fault in the open search, at any width in either theme", async () => {
  site.content.data = dataFor("cascade");
  const { page, problems } = await site.visit({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Search providers and pages" }).click();
  expect([...(await scan(page)), ...problems]).toEqual([]);
});

test("the page still fits when a reader spaces the text out", async () => {
  site.content.data = dataFor("cascade");
  const { page } = await site.visit({ reducedMotion: "reduce" });
  expect(await spacingFaults(page)).toEqual([]);
});

const SPREADING = sample({
  trouble: {
    "cloudflare/network": ["Down", at(13, 10)],
    "openai/chatgpt": ["Degraded", at(13, 15)],
    "spacexsi/grok": ["Degraded", at(13, 20)],
    "perplexity/perplexity": ["Degraded", at(13, 15)],
  },
});

test.each([
  ["on a quiet day", dataFor("quiet")],
  ["during a cascade", dataFor("cascade")],
  ["during an outage that spreads", SPREADING],
])("the first window of a phone holds the first provider's name and state %s", async (_, data) => {
  site.content.data = data;
  const viewport = { width: 390, height: 844 };
  const { page } = await site.visit({ viewport, reducedMotion: "reduce" });
  const ends = await page
    .locator(".rows .row")
    .first()
    .locator(".name, .state")
    .evaluateAll((parts) => parts.map((part) => part.getBoundingClientRect().bottom));
  expect(ends).toHaveLength(2);
  expect(Math.max(...ends)).toBeLessThanOrEqual(viewport.height);
});

test("the font that the page preloads draws its title", async () => {
  const { page } = await site.visit();
  const isOfTitle = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>("link[as=font]");
    const file = link?.href.split("/").at(-1) ?? "no font";
    const title = document.querySelector("h1") ?? document.body;
    const [drawn] = await document.fonts.load(getComputedStyle(title).font, title.textContent);
    const rules = [...document.styleSheets]
      .flatMap(({ cssRules }) => [...cssRules])
      .filter((rule) => rule instanceof CSSFontFaceRule);
    // The page holds its fonts in the order of their rules.
    const rule = rules[[...document.fonts].findIndex((font) => font === drawn)];
    return rule?.cssText.includes(file);
  });
  expect(isOfTitle).toBe(true);
});

test.each([320, 768])("a page of %i px hardly moves when its fonts come in late", async (width) => {
  const viewport = { width, height: 900 };
  const { page } = await site.visit({ path: "/robots.txt", viewport, reducedMotion: "reduce" });
  await page.route("**/*.woff2", async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  await page.goto("/about");
  await page.evaluate("document.fonts.ready.then(() => true)");
  const shift = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        let sum = 0;
        new PerformanceObserver((list) => {
          const moves = list.getEntries() as (PerformanceEntry & { value: number })[];
          for (const { value } of moves) sum += value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => {
          done(sum);
        }, 100);
      }),
  );
  expect(shift).toBeLessThan(0.1);
});

test("the page stays where it is while the focus goes through the bar", async () => {
  const { page } = await site.visit({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    scrollTo(0, 900);
    document.querySelector<HTMLElement>(".brand")?.focus({ preventScroll: true });
  });
  const places: number[] = [];
  while ((await page.locator(".bar:focus-within").count()) > 0) {
    places.push(await page.evaluate(() => scrollY));
    await page.keyboard.press("Tab");
  }
  expect(places.length).toBeGreaterThan(5);
  expect(new Set(places)).toEqual(new Set([900]));
});

test("a click into the text keeps the place of a reader who goes on with the keys", async () => {
  const { page } = await site.visit({ path: "/data" });
  const text = page.locator("main p").last();
  await text.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Tab");
  const isBehind = await page.locator(":focus").evaluate((focused) => {
    const last = [...document.querySelectorAll("main p")].at(-1);
    return last !== undefined && Boolean(last.compareDocumentPosition(focused) & 4);
  });
  expect(isBehind).toBe(true);
});

test("the skip link leads into the text", async () => {
  const { page } = await site.visit({ path: "/data" });
  for (const key of ["Tab", "Enter", "Tab"]) await page.keyboard.press(key);
  expect(await page.locator("main :focus").count()).toBe(1);
});

test("the bar covers nothing that has the focus", async () => {
  const { page } = await site.visit({ path: "/openai", reducedMotion: "reduce" });
  const covered = await page.evaluate(() => {
    const end = document.querySelector(".bar")?.getBoundingClientRect().bottom ?? Infinity;
    const parts = document.querySelectorAll<HTMLElement>("main :is(a, button, summary), .foot a");
    return [...parts].reverse().flatMap((part) => {
      part.focus();
      return part.getBoundingClientRect().top < end ? [part.textContent.trim()] : [];
    });
  });
  expect(covered).toEqual([]);
});

test("a low window shows the end of the open menu", async () => {
  const { page } = await site.visit({ viewport: { width: 320, height: 256 } });
  await page.getByRole("button", { name: "Menu" }).click();
  const last = page.getByRole("button", { name: "System theme" });
  await last.scrollIntoViewIfNeeded();
  const box = await last.boundingBox();
  expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(256);
});

test("without the script, a phone leaves the open menu at the top of the page", async () => {
  const viewport = { width: 390, height: 844 };
  const { page } = await site.visit({ viewport, javaScriptEnabled: false });
  await page.evaluate("scrollTo(0, 900)");
  expect((await page.getByRole("banner").boundingBox())?.y).toBe(-900);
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

test.each(["/", "/openai"])("forced colours set apart what is chosen on %s", async (path) => {
  const { page } = await site.visit({ path, forcedColors: "active", reducedMotion: "reduce" });
  const plain = await page.evaluate(() => {
    const { backgroundColor: empty } = getComputedStyle(document.body);
    const chosen = `:is([aria-current], [aria-pressed="true"], [aria-selected="true"])`;
    const all = document.querySelectorAll(`:is(.menu, .siblings, .choices) ${chosen}`);
    return [...all].flatMap((one) => {
      const { backgroundColor: fill } = getComputedStyle(one);
      const isPlain = fill === empty || fill.endsWith(", 0)");
      return isPlain ? [one.getAttribute("aria-label") ?? one.textContent.trim()] : [];
    });
  });
  expect(plain).toEqual([]);
});

test("the code and the sign of the chosen provider have the colour of its name in forced colours", async () => {
  const { page } = await site.visit({ path: "/openai", forcedColors: "active" });
  const colours = await page.locator(".siblings [aria-current]").evaluate((chosen) => {
    const parts = [chosen, ...chosen.querySelectorAll(".tile, .glyph")];
    return parts.map((part) => getComputedStyle(part).color);
  });
  expect(colours).toHaveLength(3);
  expect(new Set(colours).size).toBe(1);
});

test("the dot beside the last poll is filled in forced colours until the connection is lost", async () => {
  const { page } = await site.visit({ forcedColors: "active", reducedMotion: "reduce" });
  const fill = () =>
    page.locator(".live").evaluate((live) => getComputedStyle(live, "::before").backgroundColor);
  expect(await fill()).toBe("rgb(0, 0, 0)");
  await page.evaluate(() => {
    document.documentElement.classList.add("lost");
  });
  expect(await fill()).toMatch(/, 0\)$/);
});

test("on paper the page is dark on white without keys, whatever theme the reader chose", async () => {
  const { page } = await site.visit();
  await page.getByRole("button", { name: "Night theme" }).click();
  await page.evaluate("scrollTo(0, 900)");
  await page.emulateMedia({ media: "print" });
  const paper = await page.evaluate(() => {
    const { colorScheme, printColorAdjust, backgroundColor } = getComputedStyle(
      document.documentElement,
    );
    const bar = document.querySelector(".bar")?.getBoundingClientRect().top ?? NaN;
    const moving = document.getAnimations().length;
    return [colorScheme, printColorAdjust, backgroundColor, bar + scrollY, moving];
  });
  expect(paper).toEqual(["light", "exact", "rgb(255, 255, 255)", 0, 0]);
  expect(await page.locator(":is(.scripted, .key, .choices):visible").count()).toBe(0);
  expect(await scan(page)).toEqual([]);
});

test.each([
  ["/", "cascade"],
  ["/openai", "cascade"],
  ["/anthropic", "past"],
  ["/data", "quiet"],
  ["/engineering", "quiet"],
])("on paper %s, %s, keeps each part in one piece below its heading", async (path, scenario) => {
  site.content.data = dataFor(scenario);
  const viewport = { width: 740, height: 980 };
  const { page } = await site.visit({ path, viewport, reducedMotion: "reduce" });
  expect(await paperFaults(page)).toEqual([]);
});
