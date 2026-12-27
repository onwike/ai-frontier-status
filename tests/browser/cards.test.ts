import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
beforeAll(async () => {
  site = await openSite({ data: dataFor("quiet"), settings: { look } });
});
afterAll(() => site.close());

test("every page gets a picture of its own, in the size that the pages name", async () => {
  await drawCards(site.folder);
  const list = JSON.parse(await readFile(join(site.folder, "assets.json"), "utf8")) as Record<
    string,
    Assets
  >;
  const cards = list[look]?.cards ?? {};
  expect(Object.keys(cards)).toEqual(pathsOf(SEED_CATALOG));
  expect(new Set(Object.values(cards)).size).toBe(Object.keys(cards).length);
  for (const address of Object.values(cards)) {
    const picture = await readFile(join(site.folder, address));
    // The header of a PNG file holds its width and its height.
    const size = { width: picture.readUInt32BE(16), height: picture.readUInt32BE(20) };
    expect(size).toEqual(CARD);
  }
});

test("a card has room for a long name", async () => {
  const { page } = await site.visit({ viewport: CARD, bypassCSP: true });
  await page.addStyleTag({ path: `src/looks/${look}/card.css` });
  const { text = "" } = LOOKS[look]?.card("Google Gemini / Gemini Enterprise Agent Platform") ?? {};
  await page.evaluate((markup) => (document.body.innerHTML = markup), text);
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
