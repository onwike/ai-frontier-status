import { diff } from "node:util";
import { compact, wordsOf } from "../looks/markup.ts";

/** Attributes with words for a visitor, and where the words appear. */
const SAID: ReadonlyMap<string, string> = new Map([
  ["description", "description"],
  ["og:title", "shared link, title"],
  ["og:description", "shared link, description"],
  ["og:image:alt", "shared link, picture"],
  ["alt", "picture"],
  ["aria-label", "screen reader"],
  ["title", "tooltip"],
  ["placeholder", "placeholder"],
  ["data-say", "screen reader, after a click"],
  ["data-lost", "without a connection"],
]);
const ATTRIBUTE = /(?:(?:name|property)="([\w:]+)" content|([\w-]+))="([^"]+)"/g;
/** Elements that begin a line. Any other one stands beside the words before it. */
const BEGINS_A_LINE =
  /^<(?:\/?(?:br|caption|details|dialog|div|dl|fig\w+|footer|form|h\d|header|li|main|meta|nav|ol|option|p|section|summary|table|title|tr|ul)|dt)\b/;
/** With a space beside them, these stand inside a sentence. */
const IN_A_SENTENCE = /^<\/?(?:a|b|i|span|strong)\b/;

/** What a visitor reads and hears of some markup, line by line. */
export const linesOf = (markup: string): string[] =>
  compact(markup)
    .replaceAll("<wbr/>", "")
    .replace(/<details class="behind">.*?<\/details>/g, oneRowOfAKind)
    // A phone shows the head of its column before each value.
    .replace(/<td data-head="([^"]+)">/g, "<td>$1: ")
    .replace(/<[^>]+>/g, (tag, offset: number, text: string) => {
      const said = [...tag.matchAll(ATTRIBUTE)].flatMap(([, meta, name = meta ?? "", words]) =>
        SAID.has(name) ? `${SAID.get(name) ?? ""}: ${words ?? ""}` : [],
      );
      if (said.length > 0) return `\n${said.join("\n")}\n`;
      if (BEGINS_A_LINE.test(tag)) return "\n";
      const beside = text.charAt(offset - 1) + text.charAt(offset + tag.length);
      return IN_A_SENTENCE.test(tag) && beside.includes(" ") ? "" : "|";
    })
    .split("\n")
    .map((line) => {
      const words = wordsOf(line).split("|");
      const filled = words.map((one) => one.trim()).filter((one) => one !== "");
      // A comma, a colon or a full stop goes on with the words before it, and a colon leads to those after it.
      return filled
        .join(" | ")
        .replace(/ \| (?=[,:.])/g, "")
        .replace(/: \| /g, ": ");
    })
    .filter((line) => line !== "");

/** The rows behind a line. The first one stands for all that differ from it in time and figures alone. */
function oneRowOfAKind(table: string): string {
  const ROW = /<tr>.*?<\/tr>/g;
  const kindOf = (row: string) => row.replace(/<th[^>]*>[^<]*\d[^<]*<\/th>|\d/g, "");
  const kinds = Map.groupBy(table.match(ROW) ?? [], kindOf);
  return table.replace(ROW, (row) => {
    const [first, ...others] = kinds.get(kindOf(row)) ?? [];
    if (row !== first) return "";
    return others.length > 0 ? `${row}<p>[${String(others.length)} more like it]</p>` : row;
  });
}

/** The lines of two lists in one: 0 at a line of both, 1 at one of the first list alone, -1 at one of the second. */
function compared(first: readonly string[], second: readonly string[]) {
  const all = diff(first, second);
  // Two equal lists come back as nothing.
  return all.length > 0 ? all : first.map((line) => [0, line] as const);
}

/** What a page says in both looks. A line that one look alone has there begins with the look's name. */
export const inBoth = (chart: readonly string[], orbit: readonly string[]): string[] =>
  compared(chart, orbit).map(([side, line]) =>
    side === 0 ? line : `[${side === 1 ? "chart" : "orbit"}] ${line}`,
  );

/**
 * The lines that go and those that come, or all the present ones where that is shorter. In front of a
 * change stands the last unchanged line, with how many there are.
 */
export function changesOf(before: readonly string[], now: readonly string[]): readonly string[] {
  let unchanged: string[] = [];
  const changes = compared(before, now).flatMap(([side, line]) => {
    if (side === 0) {
      unchanged.push(line);
      return [];
    }
    const count = `[${String(unchanged.length)} unchanged]`;
    const place = unchanged.slice(-1).map((last) => `  ${last}  ${count}`);
    unchanged = [];
    return [...place, `${side === 1 ? "-" : "+"} ${line}`];
  });
  return changes.length < now.length ? changes : now;
}

/** A heading with the lines below it. */
export type Part = readonly [heading: string, lines: readonly string[]];

/** The text of a file. */
export const fileOf = (parts: readonly Part[]): string =>
  parts.map(([heading, lines]) => [`# ${heading}`, "", ...lines, ""].join("\n")).join("\n");
