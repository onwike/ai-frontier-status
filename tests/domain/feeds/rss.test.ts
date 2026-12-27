import { describe, expect, test } from "vitest";
import { rssItems } from "../../../src/domain/feeds/rss.ts";

const feed = (item: string): string => `<rss><channel><item>${item}</item></channel></rss>`;
const categories = (item: string) => rssItems(feed(item))[0]?.all("category");

describe("RSS items", () => {
  test("the characters that XML escapes read as themselves", () => {
    const escaped = "&lt;a&gt; &quot;b&quot; &apos;c&apos; &amp;lt;";
    expect(categories(`<category>${escaped}</category>`)).toEqual([`<a> "b" 'c' &lt;`]);
    expect(categories("<category>a&nbsp;b</category>")).toEqual(["a&nbsp;b"]);
  });

  test("CDATA is text as it stands, over several lines too", () => {
    const literal = "a <b>\n</category> &amp; &lt;";
    expect(categories(`<category><![CDATA[${literal}]]></category>`)).toEqual([literal]);
    expect(categories("<title><![CDATA[<category>a</category>]]></title>")).toEqual([]);
  });

  test("an element goes by its whole name, with or without attributes", () => {
    expect(categories('<category\n  domain="a">b</category>')).toEqual(["b"]);
    expect(categories("<x:category>a</x:category>")).toEqual([]);
    expect(categories("<category-group>a</category-group>")).toEqual([]);
  });

  test("the space around a text doesn't count", () => {
    expect(categories("<category>\n  West Europe\n</category>")).toEqual(["West Europe"]);
  });

  test("an element that every item holds once is neither missing, empty nor doubled", () => {
    const [item] = rssItems(feed("<title></title><link>a</link><link>b</link>"));
    for (const element of ["guid", "title", "link"]) {
      expect(() => item?.one(element)).toThrow(`item[0] doesn't hold one ${element}.`);
    }
  });

  test("a document that lost its start, or goes on after its end, fails", () => {
    const body = feed("<title>a</title>");
    expect(rssItems(`${body}\n`)).toHaveLength(1);
    expect(() => rssItems(body.slice("<rss>".length))).toThrow("isn't a complete RSS document");
    expect(() => rssItems(`${body}<p>b</p>`)).toThrow("isn't a complete RSS document");
  });

  test("a channel without items is quiet, and a document without a channel fails", () => {
    expect(rssItems("<rss><channel></channel></rss>")).toEqual([]);
    for (const body of ["<rss></rss>", "<rss></channel></rss>", "<rss><channel></rss>"]) {
      expect(() => rssItems(body)).toThrow("isn't a complete RSS document");
    }
  });
});
