import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import type { Assets } from "../../src/looks/document.ts";
import { LOOKS } from "../../src/looks/looks.ts";
import { CARD } from "../../src/looks/parts/card.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { drawCards } from "../../tools/draw-cards.ts";
import { dataFor } from "../pages/scenarios.ts";
import { layoutFaults } from "./layout.ts";
import { openSite, type Site } from "./visit.ts";

const look = inject("look");

let site: Site;
let list: Record<string, Assets>;
beforeAll(async () => {
  site = await openSite({ data: dataFor("quiet"), settings: { look } });
  await drawCards(site.folder);
  list = JSON.parse(await readFile(join(site.folder, "assets.json"), "utf8")) as typeof list;
});
afterAll(() => site.close());

/** Shows a card on a page of the look itself. */
async function shown(name: string): Promise<Page> {
  const { page } = await site.visit({ viewport: CARD, bypassCSP: true });
  await page.addStyleTag({ path: `src/looks/${look}/card.css` });
  const { text = "" } = LOOKS[look]?.card(name) ?? {};
  await page.evaluate((markup) => (document.body.innerHTML = markup), text);
  return page;
}

test("every page gets a picture in each look, in the size that the pages name", async () => {
  const cards = Object.values(list).map(({ cards = {} }) => cards);
  for (const one of cards) expect(Object.keys(one)).toEqual(pathsOf(SEED_CATALOG));
  const addresses = cards.flatMap((one) => Object.values(one));
  expect(new Set(addresses).size).toBe(Object.keys(LOOKS).length * pathsOf(SEED_CATALOG).length);
  for (const address of addresses) {
    const picture = await readFile(join(site.folder, address));
    // The header of a PNG file holds its width and its height.
    const size = { width: picture.readUInt32BE(16), height: picture.readUInt32BE(20) };
    expect(size).toEqual(CARD);
    const hash = createHash("sha256").update(picture).digest("hex");
    expect(address).toBe(`/assets/${hash.slice(0, 8).toUpperCase()}.png`);
  }
});

test("a picture shows the card as the look draws it", async () => {
  const page = await shown("OpenAI");
  const picture = await readFile(join(site.folder, list[look]?.cards?.["/openai"] ?? ""));
  expect(picture.equals(await page.screenshot())).toBe(true);
});

test("a card has room for a long name", async () => {
  const page = await shown("Google Gemini / Gemini Enterprise Agent Platform");
  expect((await page.locator(".share").innerText()).split(/\n+/)).toEqual([
    "AI Frontier Status",
    "Google Gemini /",
    "Gemini Enterprise Agent Platform",
    "An independent status board for frontier AI providers.",
  ]);
  expect(await layoutFaults(page)).toEqual([]);
  const purpose = await page.locator(".foot-purpose").boundingBox();
  expect((purpose?.y ?? Infinity) + (purpose?.height ?? 0)).toBeLessThanOrEqual(CARD.height);
});
