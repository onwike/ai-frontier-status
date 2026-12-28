import { expect, test } from "vitest";
import { plain } from "../../../src/domain/feeds/plain.ts";
import { rssItems } from "../../../src/domain/feeds/rss.ts";
import { ShapeError } from "../../../src/domain/shape.ts";

/** Work that grows with the text takes milliseconds here, and work that grows faster takes far longer. */
const LIMIT_MS = 5000;

const itemsIn = (body: string): unknown => {
  try {
    return rssItems(body);
  } catch (error) {
    return error;
  }
};
const itemsOf = (channel: string) => itemsIn(`<rss><channel>${channel}</channel></rss>`);
const itemsBefore = (channel: string) => itemsOf(`${channel}</item>`);
const UNMATCHED = new ShapeError("The tags of item don't match.");
const linked = (text: string) => plain(`${text})`);

test.each([
  ["<rss><channel>", 1400, itemsIn, new ShapeError("The text isn't a complete RSS document.")],
  ["<item>", 120_000, itemsOf, UNMATCHED],
  ["<item>", 120_000, itemsBefore, UNMATCHED],
  ["<item ", 40_000, itemsOf, UNMATCHED],
  ["<item ", 40_000, itemsBefore, UNMATCHED],
  ["<![CDATA[", 130_000, itemsOf, []],
  ["[", 100_000, linked, `${"[".repeat(100_000)})`],
  ["[a](", 50_000, plain, "[a](".repeat(50_000)],
  ["<http:", 40_000, plain, "<http:".repeat(40_000)],
  ["\r", 100_000, plain, ""],
])(
  "a text that repeats %j %i times and never ends it is read in time",
  (piece, times, read, result) => {
    const text = piece.repeat(times);
    const start = performance.now();
    const found = read(text);
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
    expect(found).toEqual(result);
  },
);
