import type { Page } from "playwright-core";

/** The brand, small pictures, what lies behind a drawing or marks its foot, and what a choice dims. */
const DECORATION = `defs *, .brand *, .look-picture *, .ticks *, .ring, .month-edge, .area, .base,
  .cursor, .off, .dim *`;

/** What a reader has to see as a box: the fields, the keys, and the chosen part of a group of keys. */
const BOXES = `input:not([type="radio"]), select, textarea,
  .key, .choices, .bar-keys, .bar-key:not(.bar-keys > *),
  :is(.choices, .bar-keys) > :is([aria-pressed="true"], [aria-current="true"], [aria-selected="true"])`;

/**
 * What has less than 3:1 against its ground: the edge of a box, the lines and marks of the drawings,
 * and the ring of the focus.
 */
export const faintParts = (page: Page): Promise<string[]> =>
  page.evaluate(
    ([decoration, boxes]) => {
      const paint = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
      /** The lightness of colours that lie on each other, the lowest one first. */
      const lightness = (colours: readonly string[], opacity = 1): number => {
        if (paint === null) throw new Error("There is no canvas.");
        for (const [index, colour] of colours.entries()) {
          paint.globalAlpha = index === colours.length - 1 ? opacity : 1;
          paint.fillStyle = colour;
          paint.fillRect(0, 0, 1, 1);
        }
        const [red = 0, green = 0, blue = 0] = [...paint.getImageData(0, 0, 1, 1).data].map(
          (one) => (one <= 10 ? one / 3295 : ((one / 255 + 0.055) / 1.055) ** 2.4),
        );
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      /** An element and everything around it, from the inside out. */
      const around = (one: Element | null): Element[] =>
        one === null ? [] : [one, ...around(one.parentElement)];
      const shown = <T extends Element>(selector: string): T[] =>
        [...document.querySelectorAll<T>(selector)].filter((one) =>
          one.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        );
      const faint: string[] = [];
      /** Notes a part when none of its colours stands out from the ground that it lies on. */
      const check = (part: Element, ground: Element | null, colours: string[], opacity = 1) => {
        const layers = around(ground)
          .map((one) => getComputedStyle(one).backgroundColor)
          .toReversed();
        const isClear = colours.some((colour) => {
          const [dark = 0, light = 0] = [
            lightness(layers),
            lightness([...layers, colour], opacity),
          ].toSorted((one, other) => one - other);
          return (light + 0.05) / (dark + 0.05) >= 3;
        });
        if (!isClear) faint.push(`faint: ${colours.join(", ")}: ${part.outerHTML.slice(0, 120)}`);
      };

      for (const box of shown(boxes)) {
        const { backgroundColor, borderTopColor, borderTopStyle, boxShadow } =
          getComputedStyle(box);
        const border = borderTopStyle === "none" ? [] : [borderTopColor];
        const ring = boxShadow.match(/^\w+\([^)]*\)/) ?? [];
        check(box, box.parentElement, [backgroundColor, ...border, ...ring]);
      }
      for (const shape of shown("svg :is(path, line, circle, rect)")) {
        const { stroke, fill } = getComputedStyle(shape);
        const isArea = stroke === "none" || shape.matches("circle, rect");
        // A pattern lies on a mark that has a colour of its own.
        const colours = [stroke, ...(isArea ? [fill] : [])].filter((one) =>
          /^(rgb|color)/.test(one),
        );
        if (colours.length === 0 || shape.matches(decoration)) continue;
        const opacity = around(shape)
          .map((one) => Number(getComputedStyle(one).opacity))
          .reduce((all, one) => all * one);
        check(shape, shape.closest("svg")?.parentElement ?? null, colours, opacity);
      }
      // The styles draw the arrows of the flow.
      for (const step of shown(".flow, .stage h3")) {
        const { borderRightColor, transform } = getComputedStyle(step, "::after");
        if (transform !== "none") check(step, step, [borderRightColor]);
      }
      for (const part of shown<HTMLElement>("a, button, summary, input, select, [tabindex]")) {
        part.focus({ focusVisible: true, preventScroll: true });
        // Nothing behind an open panel takes the focus.
        if (part !== document.activeElement) continue;
        // The ring of a small button lies around what belongs to it.
        const ring = [
          getComputedStyle(part),
          getComputedStyle(part, "::after"),
          getComputedStyle(part.nextElementSibling ?? part),
          getComputedStyle(part.parentElement ?? part),
        ].find(({ outlineStyle }) => outlineStyle !== "none");
        const isInside = parseFloat(ring?.outlineOffset ?? "") < 0;
        check(part, isInside ? part : part.parentElement, ring ? [ring.outlineColor] : []);
        part.blur();
      }
      return faint;
    },
    [DECORATION, BOXES] as const,
  );
