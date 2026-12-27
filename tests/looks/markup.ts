/** Markup without the white space that only serves its source. */
export const compact = (markup: string): string =>
  markup
    .replace(/\s+/g, " ")
    .replace(/ ?(\/?>)/g, "$1")
    .replace(/> </g, "><");

/** What a reader sees of it. */
export const wordsOf = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
