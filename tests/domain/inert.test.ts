import { describe, expect, test } from "vitest";
import { inert } from "../../src/domain/inert.ts";

test.each([
  "We run a small API and want a similar board. Could you share how the cascade rule works?",
  "It took 5,000 people (40%) from 10:30 to 11:45. Really... it did!\n\nThanks / Merci: 2026",
  'She said "yes." (So did he.) And then...nothing.',
  "10-12 people in 3 teams, on call 24/7 from 12/25.",
  "",
])("a text without a link stays as it is: %j", (text) => {
  expect(inert(text)).toBe(text);
});

test.each([
  ["example.com", "example[.]com"],
  ["See www.example.com/a.b.", "See www[.]example[.]com/a[.]b."],
  ["https://example.com:8080/?a=b", "https[:]//example[.]com[:]8080/?a=b"],
  ["hxxp://example.com", "hxxp[:]//example[.]com"],
  ["xn--e1afmkfd.xn--p1ai", "xn--e1afmkfd[.]xn--p1ai"],
  ["example。com, example｡com, example．com", "example[。]com, example[。]com, example[.]com"],
  ["192.0.2.1", "192[.]·0[.]·2[.]·1"],
  ["jane@example.com", "jane[@]example[.]com"],
  ["ｊａｎｅ＠ｅｘａｍｐｌｅ．ｃｏｍ", "jane[@]example[.]com"],
  [
    "mailto:jane tel:5550100 javascript:alert(1)",
    "mailto[:]jane tel[:]555·0100 javascript[:]alert(1)",
  ],
  ["h323:jane s3://bucket", "h323[:]jane s3[:]//bucket"],
  ["\\\\server\\share", "[\\]\\server\\share"],
  ["(555) 555-0100", "(555) ·555-·0100"],
  ["+1 555.555.0100", "+1 ·555[.]·555[.]·0100"],
  ["5555550100", "555·555·0100"],
  ["+1 55 501", "+1 ·55 ·501"],
  ["Tel. 118 118, fax 555-010", "Tel. 118 ·118, fax 555-·010"],
  ["Phone 13 11 14 or 11 8 33", "Phone 13 ·11 ·14 or 11 ·8 ·33"],
  ["٥٥٥٥٥٥٠١٠٠", "٥٥٥·٥٥٥·٠١٠٠"],
  ["1-800-FLOWERS or 800 GOT-JUNK", "1-800-·FLOWERS or 800 ·GOT-JUNK"],
  ["Call 911", "Call 9·11"],
  ["$25000 to $110000 in 10115 Berlin", "$25·000 to $110·000 in 10·115 Berlin"],
])("%j comes out as %j", (text, broken) => {
  expect(inert(text)).toBe(broken);
});

test("what nobody sees goes, half a character counts as unknown, and line ends are the same", () => {
  expect(inert("a\ud83db")).toBe("a\ufffdb");
  expect(inert("exam\u200bple.\u2060c\u00adom \u202egnp.exe\u202c\0\u0007")).toBe(
    "example[.]com gnp[.]exe",
  );
  expect(inert("one\r\ntwo\rthree\u2028four")).toBe("one\ntwo\nthree\nfour");
});

describe("in every mixture of signs", () => {
  /** What the detectors of mail apps look for. */
  const LINKS = [
    /[\p{L}\p{N}-][.。][\p{L}\p{N}]/u,
    /[^[]@|@[^\]]/,
    /\p{L}:[^\s\]]/u,
    /:\/|\\\\/,
    /(?:[-x‐-―−ー ()[\].~⁓∼/]{0,4}\p{Nd}){5}/u,
  ];
  const linksIn = (text: string) => LINKS.filter((link) => link.test(inert(text)));
  /** Every text of so many pieces. */
  const mixtures = (pieces: readonly string[], length: number): string[] =>
    length === 0
      ? [""]
      : mixtures(pieces, length - 1).flatMap((text) => pieces.map((piece) => text + piece));

  test("nothing looks like an address or a link", () => {
    const pieces = ["a", "com", "7", ".", "。", "@", ":", "/", "\\", " ", "[", "\u200b"];
    const texts = mixtures(pieces, 4);
    expect(texts.filter((text) => linksIn(text).length > 0)).toEqual([]);
  });

  test("nothing looks like a phone number", () => {
    const between = ["", "-", ".", " ", " (", ") ", "/", " – ", "x", "·"];
    const texts = between.flatMap((a) =>
      between.flatMap((b) =>
        between.flatMap((c) => [
          `555${a}010${b}0199${c}5`,
          `+1${a}555${b}010${c}0199`,
          `55${a}50${b}10${c}0199`,
          `118${a}118`,
          `1${a}18${b}3${c}3`,
        ]),
      ),
    );
    expect(texts.filter((text) => linksIn(text).length > 0)).toEqual([]);
  });

  test("nothing gets lost", () => {
    const pieces = ["a", "555", "0199", ".", "@", ":", "/", "\\", " ", "-", "+"];
    const whole = (text: string) => text.replace(/\[([.@:\\])\]/g, "$1").replaceAll("·", "");
    const texts = mixtures(pieces, 4);
    expect(texts.filter((text) => whole(inert(text)) !== text)).toEqual([]);
  });
});
