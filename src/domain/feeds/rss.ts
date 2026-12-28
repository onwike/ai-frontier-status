import { ShapeError } from "../shape.ts";

/** One item of an RSS feed, read by the names of its elements. */
export interface RssItem {
  /** The text of an element that every item holds once. */
  one: (element: string) => string;
  all: (element: string) => string[];
}

/** How a document ends whose channel is whole. */
const END = /<\/channel>\s*<\/rss>\s*$/;

/**
 * Reads the items of an RSS 2.0 document in the form the status feeds use, where an element inside an
 * item holds text alone.
 */
export function rssItems(body: string): RssItem[] {
  // A quiet feed holds a channel without items, so a document without a channel says nothing.
  const channel = after(/<channel[\s>]/, after(/<rss[\s>]/, body));
  if (!END.test(channel)) throw new ShapeError("The text isn't a complete RSS document.");
  const [literals, rest] = cutBehind("]]>", body);
  const markup =
    literals.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, literal: string) => escaped(literal)) +
    rest;
  return contents(markup, "item").map((item, index) => {
    const place = `item[${String(index)}]`;
    const all = (element: string) =>
      contents(withoutEmpty(item, element), element).map((inner) => {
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

/** What follows the first match. Without one, that's nothing. */
function after(start: RegExp, text: string): string {
  const found = start.exec(text);
  return found ? text.slice(found.index + found[0].length) : "";
}

/** The text up to the last of these ends, and the rest. Whatever starts in the first part ends there. */
export function cutBehind(end: string, text: string): [string, string] {
  const last = text.lastIndexOf(end);
  const cut = last === -1 ? 0 : last + end.length;
  return [text.slice(0, cut), text.slice(cut)];
}

/** The markup without the empty tags of an element, such as <category/>. */
const withoutEmpty = (markup: string, element: string): string =>
  markup.replace(new RegExp(`<${element}(?:\\s[^<>]*)?/>`, "g"), "");

/** How a piece begins that follows the name of an element. */
const TAG_REST = /^(?:\s[^<>]*)?>/;

/** What each of these elements holds. Its start and its end have to be there, and one can't hold another. */
function contents(markup: string, element: string): string[] {
  const end = `</${element}>`;
  const [before = "", ...opened] = markup.split(new RegExp(`<${element}(?![\\w:.-])`));
  const parts = opened.map((piece) => piece.split(end));
  const isWhole = parts.every(
    ([inside = "", ...rest]) => TAG_REST.test(inside) && rest.length === 1,
  );
  if (!isWhole || before.includes(end)) {
    throw new ShapeError(`The tags of ${element} don't match.`);
  }
  return parts.map(([inside = ""]) => inside.slice(inside.indexOf(">") + 1));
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
