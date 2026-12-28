import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, inject, test } from "vitest";
import { COPY } from "../../src/pages/copy.ts";
import { dateAndTimeOf, lengthOf, timeOf } from "../../src/pages/time.ts";
import { build, noRecords, records, spending } from "../pages/records.ts";
import { at, READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { scan, spacingFaults } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

const { reliability, gates, flow, handling, accuracy, cost } = COPY.engineering;
const TABS = [reliability, gates, flow, handling, accuracy, cost].map(({ name }) => name);

let site: Site;
beforeAll(async () => {
  const settings = { look: inject("look") };
  site = await openSite({ data: dataFor("quiet"), build: build(), settings });
});
beforeEach(() => {
  site.content.now = READER.now;
  site.content.records = records();
  site.content.spending = spending();
});
afterEach(() => site.leave());
afterAll(() => site.close());

const visit = () => site.visit({ path: "/engineering", reducedMotion: "reduce" });
const open = (page: Page, name: string) => page.getByRole("tab", { name }).click();

/** Lets a minute pass, until the page has taken over its new version. */
async function refresh(page: Page): Promise<void> {
  site.content.now = new Date(READER.now.getTime() + 61_000);
  await page.clock.runFor(61_000);
  const polled = page.locator("[data-polled]").first();
  await expect.poll(() => polled.textContent()).toMatch(/ 1\d\d s ago$/);
}

/**
 * Every text with a number, and the records that it leads to: its own link, or those of its row or near
 * it. A line that opens a list and counts its entries stands for itself, and the line of a rule leads to
 * the commits of its test and its code.
 */
const figuresOn = (page: Page) =>
  page.evaluate(() => {
    const link = 'a[href^="/engineering/"]';
    const figures: { text: string; sources: string[] }[] = [];
    const add = (text: string, place: Element) => {
      if (!/\d/.test(text) || place.closest('[aria-hidden="true"]') !== null) return;
      const list = place.closest("summary")?.nextElementSibling;
      const entries = list?.querySelectorAll(":scope > li, tbody > tr");
      if (text.trim() === `${String(entries?.length)} more`) return;
      if (place.closest(".commits li")?.querySelectorAll('a[href*="/commit/"]').length === 2)
        return;
      const own = place.closest(link);
      const around = place.closest("tbody tr") ?? place.closest(`:has(${link})`);
      const links = own ? [own] : [...(around?.querySelectorAll(link) ?? [])];
      const sources = links.map((one) => one.getAttribute("href") ?? "");
      figures.push({ text: text.trim(), sources: [...new Set(sources)] });
    };
    const main = document.querySelector("main") ?? document.body;
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (texts.nextNode() !== null) {
      const { nodeValue, parentElement } = texts.currentNode;
      if (parentElement !== null) add(nodeValue ?? "", parentElement);
    }
    for (const named of main.querySelectorAll("[aria-label]")) add(named.ariaLabel ?? "", named);
    return figures;
  });

/** The numbers of a text that its record doesn't hold, alone or in a time, a length or a name. */
function missingFrom(record: string, text: string): string[] {
  const numbers = new Set<number>();
  const words: string[] = [];
  JSON.parse(record, (key, value: unknown) => {
    if (typeof value === "number") {
      numbers.add(value);
      if (key.endsWith("Minutes")) words.push(lengthOf(value * 60_000));
    }
    if (typeof value !== "string") return value;
    const time = new Date(value);
    const isTime = /^\d{4}-.*Z$/.test(value);
    words.push(...(isTime ? [dateAndTimeOf(time, READER), timeOf(time, READER)] : [value]));
    return value;
  });
  const rest = words
    .toSorted((one, other) => other.length - one.length)
    .reduce((left, known) => left.replaceAll(known, ""), text);
  const found = rest.match(/(?<![\w.])\d[\d,:]*(?:\.\d+)?/g) ?? [];
  return found.filter((number) => !numbers.has(Number(number.replaceAll(",", ""))));
}

/** The records of a board that got no reading of a source since the day before, and raised five alarms. */
function silent() {
  const { reliability: known, ...others } = records();
  const [source, ...sources] = known.sources ?? [];
  if (source === undefined) throw new Error("There is no source.");
  const longest = { ...source, lastReadAt: at(-2, 52).toISOString(), longestGapMinutes: 878 };
  const [alarm] = known.alarms;
  if (alarm === undefined) throw new Error("There is no alarm.");
  const alarms = [1, 2, 3, 4, 5].map((hour) => ({
    ...alarm,
    raisedAt: at(hour).toISOString(),
    clearedAt: at(hour, 30).toISOString(),
  }));
  return { ...others, reliability: { ...known, sources: [longest, ...sources], alarms } };
}

test.each([
  ["with every part at work", records(), spending()],
  ["after a source was silent for hours", silent(), spending()],
  [
    "before the first poll",
    noRecords(),
    { ...spending(), spentDollars: 0, estimatedDollars: 0, tokensToday: 0 },
  ],
])("every number stands in a record that it links to, %s", async (_, recorded, spent) => {
  site.content.records = recorded;
  site.content.spending = spent;
  const { page, problems } = await visit();
  const figures = await figuresOn(page);
  expect(figures.length).toBeGreaterThan(20);
  const untraced: string[] = [];
  for (const { text, sources } of figures) {
    const answers = await Promise.all(sources.map((source) => page.request.get(source)));
    expect(answers.map((answer) => answer.headers()["content-type"])).toEqual(
      sources.map(() => "application/json"),
    );
    const held = await Promise.all(answers.map((answer) => answer.text()));
    if (!held.some((record) => missingFrom(record, text).length === 0)) untraced.push(text);
  }
  expect([...untraced, ...problems]).toEqual([]);
});

test.each(TABS)(
  "a scan finds no fault on the tab %s, at any width in either theme",
  async (tab) => {
    site.content.records = silent();
    const { page, problems } = await visit();
    await open(page, tab);
    expect([...(await scan(page)), ...problems]).toEqual([]);
  },
);

test("a scan finds no fault before the first poll", async () => {
  site.content.records = noRecords();
  const { page, problems } = await visit();
  expect([...(await scan(page)), ...problems]).toEqual([]);
});

test("every tab still fits when a reader spaces the text out", async () => {
  site.content.records = silent();
  const { page } = await visit();
  for (const tab of TABS) {
    await open(page, tab);
    expect(await spacingFaults(page)).toEqual([]);
  }
});

test("the older alarms go on in the columns of the newest", async () => {
  site.content.records = silent();
  const { page } = await visit();
  await page.locator("#reliability .rest > summary").click();
  const columns = await page
    .locator("#reliability .block:has(> .rest) .records tbody tr")
    .evaluateAll((rows) =>
      rows.map(({ children }) => [...children].map((cell) => cell.getBoundingClientRect().left)),
    );
  expect(columns).toEqual(Array.from({ length: 5 }, () => columns[0]));
});

test("a time in a table stays on one line, at any width", async () => {
  site.content.records = silent();
  const { page } = await visit();
  await page.evaluate(() => {
    for (const table of document.querySelectorAll("details")) table.open = true;
  });
  for (const tab of [reliability.name, accuracy.name]) {
    await open(page, tab);
    for (const width of [1280, 720, 660, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const broken = await page
        .locator(".records :is(th, td, a), .behind-in :is(td, a)")
        .evaluateAll((cells) => {
          const range = document.createRange();
          return cells
            .flatMap(({ childNodes }) => [...childNodes])
            .filter((node) => node instanceof Text && / [AP]M$/.test(node.data))
            .filter((time) => {
              range.selectNodeContents(time);
              return range.getClientRects().length > 1;
            })
            .map(({ textContent }) => textContent);
        });
      expect(broken, `at ${String(width)} px`).toEqual([]);
    }
  }
});

test("the arrow keys bring each tab into view on a phone, and only the tabs move for it", async () => {
  const viewport = { width: 320, height: 700 };
  const { page } = await site.visit({ path: "/engineering", viewport });
  await page.getByRole("tab", { name: reliability.name }).focus();
  const cut: string[] = [];
  for (const name of TABS.slice(1)) {
    await page.keyboard.press("ArrowRight");
    const { left, right } = await page
      .getByRole("tab", { name, selected: true })
      .evaluate((tab) => tab.getBoundingClientRect());
    if (Math.ceil(left) < 0 || Math.floor(right) > viewport.width) cut.push(name);
  }
  expect(cut).toEqual([]);
  expect(await page.getByRole("tabpanel").innerText()).toContain(cost.tokens);
  expect(await page.evaluate(() => scrollX)).toBe(0);
});

test("a chosen tab stands whole in the row of a phone, and the page stays where it is", async () => {
  const viewport = { width: 390, height: 844 };
  const { page } = await site.visit({ path: "/engineering", viewport });
  const placeOf = (selector: string) =>
    page.locator(selector).evaluate((one) => {
      const { left, right, top } = one.getBoundingClientRect();
      return { left: Math.ceil(left), right: Math.floor(right), top };
    });
  const row = await placeOf(".tabs");
  await page.getByRole("tab", { name: reliability.name }).focus();
  const [there, back] = [TABS.map(() => "ArrowRight"), TABS.map(() => "ArrowLeft")];
  for (const key of [...there, "End", ...back]) {
    await page.keyboard.press(key);
    const tab = await placeOf("[role=tab][aria-selected=true]");
    expect(tab.left).toBeGreaterThanOrEqual(row.left);
    expect(tab.right).toBeLessThanOrEqual(row.right);
    expect((await placeOf(".tabs")).top).toBe(row.top);
  }
});

/** What has less than 3:1 between the ring of its focus and the ground around it. */
const faintRings = (page: Page) =>
  page.evaluate(() => {
    const paint = new OffscreenCanvas(1, 1).getContext("2d");
    /** The lightness of colours that lie on each other, the lowest one first. */
    const lightness = (colours: readonly string[]): number => {
      if (paint === null) throw new Error("There is no canvas.");
      for (const colour of colours) {
        paint.fillStyle = colour;
        paint.fillRect(0, 0, 1, 1);
      }
      const [red = 0, green = 0, blue = 0] = [...paint.getImageData(0, 0, 1, 1).data].map((one) =>
        one <= 10 ? one / 3295 : ((one / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    for (const table of document.querySelectorAll("details")) table.open = true;
    const parts = document.querySelectorAll<HTMLElement>(
      "main :is(a, button, summary, [tabindex])",
    );
    return [...parts].flatMap((part) => {
      if (part.tabIndex < 0 || !part.checkVisibility()) return [];
      part.focus();
      const { outlineColor, outlineOffset, outlineStyle } = getComputedStyle(part);
      const grounds: string[] = [];
      let place = parseFloat(outlineOffset) < 0 ? part : part.parentElement;
      for (; place !== null; place = place.parentElement) {
        grounds.unshift(getComputedStyle(place).backgroundColor);
      }
      const [dark = 0, light = 0] = [grounds, [...grounds, outlineColor]]
        .map(lightness)
        .toSorted((one, other) => one - other);
      const isClear = outlineStyle !== "none" && (light + 0.05) / (dark + 0.05) >= 3;
      return isClear ? [] : [part.textContent.trim()];
    });
  });

test.each(["light", "dark"] as const)(
  "the ring of the focus stands out from every ground in the %s theme",
  async (colorScheme) => {
    const { page } = await site.visit({ path: "/engineering", colorScheme });
    const faint: string[] = [];
    for (const tab of TABS) {
      await open(page, tab);
      // The rings show once a reader uses the keyboard.
      await page.keyboard.press("Tab");
      faint.push(...(await faintRings(page)));
    }
    expect([...new Set(faint)]).toEqual([]);
  },
);

test("a part of the drawing shows its text when a reader chooses it, and keeps it", async () => {
  const { page } = await visit();
  await open(page, flow.name);
  const shown = page.locator(".picked:visible");
  expect(await shown.innerText()).toContain(flow.parts.poller.text);
  const button = page.getByRole("button", { name: "KV Page cache" });
  await button.click();
  await refresh(page);
  expect(await shown.innerText()).toContain(flow.parts.cache.text);
  expect(await button.getAttribute("aria-expanded")).toBe("true");
  expect(await page.locator("[aria-expanded=true]").count()).toBe(1);
});

test.each(["tab-flow", "flow", "part-cache"])("#%s keeps the focus in a refresh", async (id) => {
  const { page } = await visit();
  await open(page, flow.name);
  await page.locator(`#${id}`).focus();
  await refresh(page);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe(id);
});

test("the bar and the tabs never cover what has the focus", async () => {
  const { page } = await visit();
  await open(page, flow.name);
  await page.setViewportSize({ width: 1280, height: 500 });
  const covered = await page.locator(".section:not([hidden]) :is(a, button)").evaluateAll((all) =>
    all.flatMap((one) =>
      // The reader has scrolled until it stands this far below the edge of the window.
      [20, 60, 100].flatMap((top) => {
        (document.activeElement as HTMLElement).blur();
        scrollTo(0, scrollY + one.getBoundingClientRect().top - top);
        (one as HTMLElement).focus();
        const { x, y, width } = one.getBoundingClientRect();
        return one.contains(document.elementFromPoint(x + width / 2, y + 2))
          ? []
          : `${one.textContent.trim()} at ${String(top)}`;
      }),
    ),
  );
  expect(covered).toEqual([]);
});

test("without the script every section and every text is there", async () => {
  const { page } = await site.visit({ path: "/engineering", javaScriptEnabled: false });
  const words = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const headings = [reliability, flow, accuracy, cost].map(({ heading }) => heading.join(" "));
  headings.push(gates.heading("five").join(" "));
  const texts = Object.values(flow.parts).map(({ text }) => text);
  for (const text of [...headings, handling.heading, "KV Page cache", ...texts]) {
    expect(words).toContain(text);
  }
  const part = page.locator("#part-cache");
  expect(await part.evaluate((one) => getComputedStyle(one).cursor)).toBe("default");
});

test.each(["/engineering", "/openai/api"])(
  "without the script %s has no control that does nothing",
  async (path) => {
    const { page } = await site.visit({ path, javaScriptEnabled: false });
    const controls = page.locator("main :is(button:enabled, [tabindex]):visible");
    expect(await controls.count()).toBe(0);
  },
);
