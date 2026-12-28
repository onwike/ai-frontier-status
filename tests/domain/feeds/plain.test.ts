import { describe, expect, test } from "vitest";
import { plain, shortened } from "../../../src/domain/feeds/plain.ts";

describe("A text from a status page", () => {
  test.each([
    ["🔎 We are investigating.\n\n🛠️ A fix is out.", "We are investigating. A fix is out."],
    ['See the [status page](https://example.com/a "a") now.', "See the status page now."],
    ["See [the docs](https://example.com/?a[]=1) (new)", "See the docs (new)"],
    ["Details: <https://example.com/a> ", "Details: https://example.com/a"],
    ["`logprobs` is **off** for now.", "logprobs is off for now."],
    ["Do this:\n- Add it\n* Remove it\n• Try it", "Do this: Add it Remove it Try it"],
    [
      "**Summary**\nMany products fail.\n**Description:**\nSome\u00a0regions.",
      "Many products fail. Some regions.",
    ],
    ["## \\# Incident Report\n### Detail\nPower\\-related.", "Power-related."],
    ["Errors of 5 * 3 - 1 % at 10 < 12.", "Errors of 5 * 3 - 1 % at 10 < 12."],
    ["Fix #4 is **not** a heading\n#5 neither", "Fix #4 is not a heading #5 neither"],
  ])("%j reads as %j", (markup, text) => {
    expect(plain(markup)).toBe(text);
  });

  test("loses what nobody sees, and keeps the space of a tab and of every line end", () => {
    const unseen = "\u202eErrors\u202c on the A\u200bPI\u0000\u{e0041}";
    expect(plain(unseen)).toBe("Errors on the API");
    expect(plain("## Summary\r\nErrors\tand\u2028delays\vagain")).toBe("Errors and delays again");
  });
});

describe("A long text", () => {
  test("stays whole up to 400 characters", () => {
    const text = `${"word ".repeat(79)}end..`;
    expect(text).toHaveLength(400);
    expect(shortened(text)).toBe(text);
  });

  test("ends with the last sentence that fits", () => {
    const first = "The cause is known. A fix is on its way!";
    expect(shortened(`${first} ${"word ".repeat(100)}.`)).toBe(`${first} …`);
  });

  test("ends with a whole word when its first sentence is too long", () => {
    const text = shortened("word ".repeat(100));
    expect(text).toBe(`${"word ".repeat(80).trimEnd()} …`);
  });
});
