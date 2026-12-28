import { visible } from "../inert.ts";
import { cutBehind } from "./rss.ts";

/** The most characters that one title or update keeps. */
const LONGEST = 400;

/**
 * What a status page wrote, on one line, without its markup or anything that nobody sees. A line that
 * is only a heading goes.
 */
export function plain(markup: string): string {
  return unlinked(visible(markup.replace(/[\t\v\f]/g, " ")))
    .replace(/^[^\S\n]*(?:#{1,6}[^\S\n].*|\*\*[^*\n]+\*\*:?)[^\S\n]*$/gm, "")
    .replace(/^[^\S\n]*[-*•][^\S\n]+/gm, "")
    .replace(/<(https?:[^<>]+)>/g, "$1")
    .replace(/\*\*|`|\\(?=[^\w\s])/g, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Each link as its own words. */
function unlinked(markup: string): string {
  const [linked, rest] = cutBehind(")", markup);
  return linked.replace(/\[([^[\]]+)\]\([^)]+\)/g, "$1") + rest;
}

/** A long text up to the end of a sentence, or of a word if its first sentence is too long. */
export function shortened(text: string): string {
  if (text.length <= LONGEST) return text;
  const start = text.slice(0, LONGEST);
  const whole = /^.*[.!?](?=\s)/.exec(start)?.[0] ?? start.slice(0, start.lastIndexOf(" "));
  return `${whole} …`;
}
