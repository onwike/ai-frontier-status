import axe from "axe-core";
import type { Page } from "playwright-core";
import { TestRunner, type RunnerTestCase } from "vitest";
import type { Scanned } from "../../tools/build-report.ts";
import { faintParts } from "./contrast.ts";
import { layoutFaults } from "./layout.ts";

export const WIDTHS = [320, 390, 768, 1024, 1280];
const THEMES = ["light", "dark"] as const;
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** The spacing that a reader may set, as the accessibility guidelines name it. */
const SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`;

/** The contrast of a text can't be read off a pattern behind it, so the page and its sheets go without one. */
const PLAIN = ":is(body, .sheet) { background-image: none !important; }";
const PATTERNS = ["bgGradient", "bgImage"];

/** What a scan finds on a page at these widths in either theme, with all of its parts open. */
export async function scan(page: Page, widths: readonly number[] = WIDTHS): Promise<string[]> {
  const faults: string[] = [];
  await adopt(page, PLAIN);
  await page.evaluate(() => {
    for (const part of document.querySelectorAll("details")) part.open = true;
  });
  await page.evaluate(axe.source);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    // The bar covers whatever has scrolled below it.
    await page.evaluate(() => {
      scrollTo(0, 0);
    });
    for (const colorScheme of THEMES) {
      await page.emulateMedia({ colorScheme });
      const found = [...(await violations(page)), ...(await faintParts(page))];
      if (colorScheme === "light") found.push(...(await layoutFaults(page)));
      faults.push(...found.map((fault) => `${String(width)} ${colorScheme}: ${fault}`));
    }
  }
  return faults;
}

const adopt = (page: Page, rules: string): Promise<void> =>
  page.evaluate((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    document.adoptedStyleSheets = [sheet];
  }, rules);

async function violations(page: Page): Promise<string[]> {
  const { violations, incomplete } = await page.evaluate(async (values) => {
    const { axe: scanner } = window as unknown as { axe: typeof axe };
    // A dimmed code only repeats the name beside it.
    const place = { exclude: [[".dim .tile"]] };
    return scanner.run(place, { runOnly: { type: "tag", values } });
  }, RULES);
  const untold = incomplete.map((result) => ({
    ...result,
    nodes: result.nodes.filter(isOnPattern),
  }));
  const issues = [...violations, ...untold].flatMap(({ id, help, nodes }) =>
    nodes.map(({ html }) => `${id}: ${help}: ${html.slice(0, 160)}`),
  );
  noteScan(issues.length);
  return issues;
}

/** Whether the scanner couldn't tell the contrast of a text because of a pattern behind it. */
const isOnPattern = ({ any }: axe.NodeResult): boolean =>
  any.some(({ data }) =>
    PATTERNS.includes((data as { messageKey?: string } | null)?.messageKey ?? ""),
  );

/** Adds a scan to those of the running test, for the report of the build. */
function noteScan(found: number): void {
  const { meta } = TestRunner.getCurrentTest<RunnerTestCase>();
  const { scans, issues }: Scanned = meta.scanned ?? { scans: 0, issues: 0 };
  meta.scanned = { scans: scans + 1, issues: issues + found };
}

/** What no longer fits at any width once a reader spaces the text out. */
export async function spacingFaults(page: Page): Promise<string[]> {
  const faults: string[] = [];
  await adopt(page, SPACING);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    faults.push(...(await layoutFaults(page)).map((fault) => `${String(width)}: ${fault}`));
  }
  return faults;
}
