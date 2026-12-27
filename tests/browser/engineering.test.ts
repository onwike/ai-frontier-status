import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, inject, test } from "vitest";
import { COPY } from "../../src/pages/copy.ts";
import { dateAndTimeOf, timeOf } from "../../src/pages/time.ts";
import { build, noRecords, records } from "../pages/records.ts";
import { READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { scan, spacingFaults } from "./scan.ts";
import { openSite, type Site } from "./visit.ts";

const { reliability, gates, flow, handling, accuracy } = COPY.engineering;
const TABS = [reliability.name, gates.name, flow.name, handling.name, accuracy.name];

let site: Site;
beforeAll(async () => {
  const settings = { look: inject("look") };
  site = await openSite({ data: dataFor("quiet"), build: build(), settings });
});
beforeEach(() => {
  site.content.now = READER.now;
  site.content.records = records();
});
afterEach(() => site.leave());
afterAll(() => site.close());

const visit = () => site.visit({ path: "/engineering", reducedMotion: "reduce" });
const open = (page: Page, name: string) => page.getByRole("tab", { name }).click();

/** Every text with a number, and the records that it leads to: its own link or the nearest ones. */
const figuresOn = (page: Page) =>
  page.evaluate(() => {
    const link = 'a[href^="/engineering/"]';
    const figures: { text: string; sources: string[] }[] = [];
    const add = (text: string, place: Element) => {
      if (!/\d/.test(text) || place.closest('[aria-hidden="true"]') !== null) return;
      const around = place.closest(`${link}, :has(${link})`);
      const links = around?.matches(link) ? [around] : around?.querySelectorAll(link);
      const sources = [...(links ?? [])].map((one) => one.getAttribute("href") ?? "");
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

/** The numbers of a text that a record doesn't hold, neither as a number nor in a time or a name. */
function missingFrom(record: string, text: string): string[] {
  const numbers = new Set<number>();
  const words: string[] = [];
  JSON.parse(record, (_, value: unknown) => {
    if (typeof value === "number") numbers.add(value);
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

test.each([
  ["with every part at work", records()],
  ["before the first poll", noRecords()],
])("every number stands in a record that it links to, %s", async (_, recorded) => {
  site.content.records = recorded;
  const { page, problems } = await visit();
  const figures = await figuresOn(page);
  expect(figures.length).toBeGreaterThan(20);
  const untraced: string[] = [];
  for (const { text, sources } of figures) {
    const answers = await Promise.all(sources.map((source) => page.request.get(source)));
    expect(answers.map((answer) => answer.headers()["content-type"])).toEqual(
      sources.map(() => "application/json; charset=utf-8"),
    );
    const held = await Promise.all(answers.map((answer) => answer.text()));
    if (!held.some((record) => missingFrom(record, text).length === 0)) untraced.push(text);
  }
  expect([...untraced, ...problems]).toEqual([]);
});

test.each(TABS)(
  "a scan finds no fault on the tab %s, at any width in either theme",
  async (tab) => {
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
  const { page } = await visit();
  for (const tab of TABS) {
    await open(page, tab);
    expect(await spacingFaults(page)).toEqual([]);
  }
});

test("a phone reaches the last tab, and only the tabs move for it", async () => {
  const viewport = { width: 320, height: 700 };
  const { page } = await site.visit({ path: "/engineering", viewport });
  await open(page, accuracy.name);
  expect(await page.getByRole("tabpanel").innerText()).toContain(accuracy.flagged);
  expect(await page.evaluate(() => scrollX)).toBe(0);
});

test("a part of the drawing shows its text when a reader chooses it, and keeps it", async () => {
  const { page } = await visit();
  await open(page, flow.name);
  const shown = page.locator(".picked:visible");
  expect(await shown.innerText()).toContain(flow.parts.poller.text);
  const button = page.getByRole("button", { name: "KV Page cache" });
  await button.click();
  site.content.now = new Date(READER.now.getTime() + 61_000);
  await page.clock.runFor(61_000);
  const polled = page.locator("[data-polled]").first();
  await expect.poll(() => polled.textContent()).toMatch(/ 1\d\d s ago$/);
  expect(await shown.innerText()).toContain(flow.parts.cache.text);
  expect(await button.getAttribute("aria-expanded")).toBe("true");
  expect(await page.locator("[aria-expanded=true]").count()).toBe(1);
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
  const headings = [reliability, flow, accuracy].map(({ heading }) => heading.join(" "));
  headings.push(gates.heading("five").join(" "));
  const texts = Object.values(flow.parts).map(({ text }) => text);
  for (const text of [...headings, handling.heading, ...texts]) {
    expect(words).toContain(text);
  }
  expect(await page.getByRole("tab").count()).toBe(0);
});
