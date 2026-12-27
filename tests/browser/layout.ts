import type { Page } from "playwright-core";

/** Texts without enough room, and boxes that stick out of the window, in words. */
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
    const isFree = (element: Element) => element.closest("dialog, .behind-in, .tabs, svg") === null;
    const faults: string[] = [];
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
