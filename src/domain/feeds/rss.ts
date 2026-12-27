import { ShapeError } from "../shape.ts";

/** One item of an RSS feed, read by the names of its elements. */
export interface RssItem {
  /** The text of an element that every item holds once. */
  one: (element: string) => string;
  all: (element: string) => string[];
}

/** A quiet feed holds a channel without items, so a document without a channel says nothing. */
const COMPLETE = /<rss[\s>][\s\S]*<channel[\s>][\s\S]*<\/channel>\s*<\/rss>\s*$/;

/**
 * Reads the items of an RSS 2.0 document in the form the status feeds use, where an element inside an
 * item holds text alone.
 */
export function rssItems(body: string): RssItem[] {
  if (!COMPLETE.test(body)) throw new ShapeError("The text isn't a complete RSS document.");
  const markup = body.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, literal: string) =>
    escaped(literal),
  );
  return contents(markup, "item").map((item, index) => {
    const place = `item[${String(index)}]`;
    const all = (element: string) =>
      contents(item, element).map((inner) => {
        if (inner.includes("<")) throw new ShapeError(`${place}.${element} holds more than text.`);
        return unescaped(inner).trim();
      });
    const one = (element: string) => {
      const [value, ...others] = all(element);
      if (value === undefined || value === "" || others.length > 0) {
        throw new ShapeError(`${place} doesn't hold one ${element}.`);
      }
      return value;
    };
    return { one, all };
  });
}

function contents(markup: string, element: string): string[] {
  const pattern = new RegExp(`<${element}(?:\\s[^>]*)?>([\\s\\S]*?)</${element}>`, "g");
  return [...markup.matchAll(pattern)].map(([, inner = ""]) => inner);
}

function escaped(literal: string): string {
  return literal.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&amp;": "&",
};

export function unescaped(markup: string): string {
  return markup.replace(/&\w+;/g, (entity) => ENTITIES[entity] ?? entity);
}
