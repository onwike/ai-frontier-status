import { expect } from "vitest";

/** Markup without the white space that only serves its source. */
export const compact = (markup: string): string =>
  markup
    .replace(/\s+/g, " ")
    .replace(/ ?(\/?>)/g, "$1")
    .replace(/> </g, "><");

/** What a reader sees of it. */
export const wordsOf = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();

/** Every element is closed in its turn, and no value is missing or brings a style of its own. */
export function expectWholeMarkup(markup: string): void {
  const open: string[] = [];
  for (const [, close, name = "", self] of markup.matchAll(/<(\/?)([a-zA-Z0-9]+)[^>]*?(\/?)>/g)) {
    if (self === "/" || ["br", "input"].includes(name)) continue;
    if (close === "") open.push(name);
    else expect(open.pop()).toBe(name);
  }
  expect(open).toEqual([]);
  expect(markup).not.toMatch(/ style=|undefined|null|NaN|Infinity|\[object/);
}
