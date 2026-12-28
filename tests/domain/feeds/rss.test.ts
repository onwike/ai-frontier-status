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

  test("an item that isn't opened and closed properly fails the whole document", () => {
    const whole = "<item><title>a</title></item>";
    for (const broken of [
      "<item><title>b</title>",
      "<item<x><title>b</title></item>",
      '<item a="b < c"><title>b</title></item>',
      "<item/>",
      "<itm><title>b</title></item>",
    ]) {
      for (const items of [broken + whole, whole + broken]) {
        const read = () => rssItems(`<rss><channel>${items}</channel></rss>`);
        expect(read).toThrow("The tags of item don't match.");
      }
    }
  });

  test("an element inside an item has to be opened and closed properly too", () => {
    for (const broken of [
      "<category>a",
      "<category<x>a</category>",
      "<category a='<'>b</category>",
    ]) {
      expect(() => categories(broken)).toThrow("The tags of category don't match.");
    }
  });

  test("an empty tag inside an item says nothing", () => {
    for (const empty of ["<category/>", "<category />", '<category domain="a" />']) {
      expect(categories(empty)).toEqual([]);
      expect(categories(`${empty}<category>a</category>${empty}`)).toEqual(["a"]);
    }
  });

  test("a channel without items is quiet, and a document without a channel fails", () => {
    expect(rssItems("<rss><channel></channel></rss>")).toEqual([]);
    for (const body of ["<rss></rss>", "<rss></channel></rss>", "<rss><channel></rss>"]) {
      expect(() => rssItems(body)).toThrow("isn't a complete RSS document");
    }
  });
});
