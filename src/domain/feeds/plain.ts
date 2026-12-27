/** The most characters that one update keeps. */
const LONGEST = 400;

/** What a status page wrote, on one line and without its markup. A line that is only a heading goes. */
export function plain(markup: string): string {
  return markup
    .replace(/^[^\S\n]*(?:#{1,6}[^\S\n].*|\*\*[^*\n]+\*\*:?)[^\S\n]*$/gm, "")
    .replace(/^[^\S\n]*[-*•][^\S\n]+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/\*\*|`|\\(?=[^\w\s])/g, "")
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A long text up to the end of a sentence, or of a word if its first sentence is too long. */
export function shortened(text: string): string {
  if (text.length <= LONGEST) return text;
  const start = text.slice(0, LONGEST);
  const whole = /^.*[.!?](?=\s)/.exec(start)?.[0] ?? start.slice(0, start.lastIndexOf(" "));
  return `${whole} …`;
}
