import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { chromium, type Page } from "playwright-core";
import type { Assets } from "../src/looks/document.ts";
import { LOOKS } from "../src/looks/looks.ts";
import { CARD } from "../src/looks/parts/card.ts";
import { noData } from "../src/pages/data.ts";
import { pathsOf } from "../src/pages/paths.ts";
import { SEED_CATALOG } from "../src/seed-catalog.ts";
import { pageAt } from "../src/site/pages.ts";

/** Chrome gets everything under this address from the folder of the built site. */
const SITE = "http://site.local";

/** Draws the picture for shared links to each page, in every look, and adds it to the list of assets. */
export async function drawCards(folder: string): Promise<void> {
  const file = `${folder}/assets.json`;
  const list = JSON.parse(await readFile(file, "utf8")) as Record<string, Assets>;
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ viewport: CARD });
  await context.route("**/*", (route) =>
    route.fulfill({ path: `${folder}${new URL(route.request().url()).pathname}` }),
  );
  const complete = await Promise.all(
    Object.entries(list).map(async ([look, assets]) => {
      const page = await context.newPage();
      await page.setContent(`<!doctype html><link rel="stylesheet" href="${SITE}${assets.style}">`);
      await page.addStyleTag({ path: `src/looks/${look}/card.css` });
      return [look, { ...assets, cards: await cardsIn(look, page, folder) }] as const;
    }),
  );
  await browser.close();
  await writeFile(file, JSON.stringify(Object.fromEntries(complete)));
}

/** Draws the cards of a look one after the other, and gives the address of each under its page's path. */
async function cardsIn(look: string, page: Page, folder: string): Promise<Record<string, string>> {
  const cards: Record<string, string> = {};
  for (const path of pathsOf(SEED_CATALOG)) {
    const markup = LOOKS[look]?.card(nameOf(path)).text ?? "";
    await page.evaluate(`document.body.innerHTML = ${JSON.stringify(markup)}`);
    const picture = await page.screenshot();
    const hash = createHash("sha256").update(picture).digest("hex").slice(0, 8).toUpperCase();
    cards[path] = `/assets/${hash}.png`;
    await writeFile(`${folder}${cards[path]}`, picture);
  }
  return cards;
}

/** The name of the page at an address. */
function nameOf(path: string): string {
  const now = new Date();
  const url = new URL(path, SITE);
  const page = pageAt(url, noData(SEED_CATALOG, now), { now, zone: "UTC" }, {}, null);
  return page.address.name;
}
