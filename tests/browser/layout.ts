import type { Page } from "playwright-core";

/** Texts without enough room, and what is wider than the window, in words. */
export const layoutFaults = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    // What is clipped away is there for screen readers alone.
    const clipped = [...document.querySelectorAll("body *")].filter(
      (element) => getComputedStyle(element).clipPath !== "none",
    );
    const isShown = (element: Element) =>
      element.checkVisibility({ visibilityProperty: true }) &&
      !clipped.some((one) => one.contains(element));
    // What scrolls or closes on its own may be larger than the window.
    const isFree = (element: Element) =>
      element.closest("dialog, .behind-in, .tabs, svg:not(.spread-line)") === null;
    const faults: string[] = [];
    const { scrollWidth } = document.documentElement;
    if (scrollWidth > innerWidth) faults.push(`the page is ${String(scrollWidth)} px wide`);
    const texts: { text: string; owner: Element; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const owner = node.parentElement;
      const text = (node.nodeValue ?? "").trim();
      if (owner === null || text === "" || !isShown(owner) || !isFree(owner)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // A frame around the text belongs to it.
      const framed = getComputedStyle(owner).borderLeftStyle !== "none";
      const boxes = framed ? [owner.getBoundingClientRect()] : range.getClientRects();
      for (const box of boxes) texts.push({ text, owner, box });
      const isNarrow = range.getBoundingClientRect().width < innerWidth / 2;
      if (isNarrow && boxes.length > 5 && text.length / boxes.length < 10) {
        faults.push(`"${text}" is squeezed`);
      }
    }
    for (const [index, one] of texts.entries()) {
      if (one.box.right > innerWidth + 0.5 || one.box.left < -0.5) {
        faults.push(`"${one.text}" sticks out of the window`);
      }
      for (const other of texts.slice(index + 1)) {
        // A word inside a sentence stands close to the rest of it.
        if (one.owner.contains(other.owner) || other.owner.contains(one.owner)) continue;
        if (one.owner.closest(".bar") !== other.owner.closest(".bar")) continue;
        const wide =
          Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left);
        const high =
          Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top);
        if (wide > -2 && high > 4) faults.push(`"${one.text}" touches "${other.text}"`);
      }
    }
    for (const box of document.querySelectorAll("a, button, summary, input, section, table")) {
      const { left, right } = box.getBoundingClientRect();
      if (!isShown(box) || !isFree(box)) continue;
      // A click on the label around a control counts as one on the control.
      const { width, height } = (box.closest("label") ?? box).getBoundingClientRect();
      const name = box.getAttribute("aria-label") ?? (box.textContent.trim() || box.tagName);
      if (right > innerWidth + 0.5 || left < -0.5) faults.push(`${name} sticks out of the window`);
      const isTarget = box.matches("a, button, summary, input");
      if (isTarget && Math.min(width, height) < 24) faults.push(`${name} is a small target`);
    }
    return [...new Set(faults)];
  });

/** What a printer keeps in one piece. */
const PIECES = `li, tr, dl > div, .sheet-head, .part-head, .passage:not(:has(dl)), .half, .block,
  .platforms, .map, .spread, .history, .dependencies, .foot`;

/** What a page on paper cuts in two, and the headings that it parts from what follows them. */
export async function paperFaults(page: Page): Promise<string[]> {
  await page.emulateMedia({ media: "print" });
  return page.evaluate((pieces) => {
    // Columns as large as the window end where a printer starts the next sheet.
    const sheets = { columns: "100vw", columnGap: "0", columnFill: "auto", height: "100vh" };
    Object.assign(document.body.style, sheets);
    const isShown = (element: Element) =>
      element.checkVisibility() && getComputedStyle(element).clipPath === "none";
    const sheetOf = (element: Element) =>
      Math.floor((element.getClientRects()[0]?.left ?? 0) / innerWidth);
    const shown = [...document.querySelectorAll("body *")].filter(isShown);
    const texts = shown.filter(({ childNodes }) =>
      [...childNodes].some((node) => node instanceof Text && node.data.trim() !== ""),
    );
    const faults = shown.filter((element) => {
      if (element.matches(pieces)) return element.getClientRects().length > 1;
      if (!element.matches("h2, h3")) return false;
      const next = texts.find(
        (text) => element.compareDocumentPosition(text) === Node.DOCUMENT_POSITION_FOLLOWING,
      );
      return next !== undefined && sheetOf(next) !== sheetOf(element);
    });
    return faults.map(({ textContent }) => textContent.replace(/\s+/g, " ").trim().slice(0, 60));
  }, PIECES);
}
