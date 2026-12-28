const LINE_END = /\r\n?|[\u0085\u2028\u2029]/g;
/** Control characters apart from the line end, and what nobody sees, such as marks of direction. */
const UNSEEN = /[^\P{Cc}\n]|\p{Default_Ignorable_Code_Point}/gu;
/** A dot inside a word, an at sign, the colon of a protocol and the first of two backslashes. */
const LINK_SIGN = /(?<=[^\s.。])[.。](?=[\p{L}\p{N}])|@|(?<=\p{L}\p{N}*):(?=\S)|:(?=\/)|\\(?=\\)/gu;
/** Five digits or more, or four behind a plus, with no more between them than phone numbers have. */
const PHONE_NUMBER = /[\p{Nd}+](?:[ ()[\]./~⁓∼−ーx\p{Pd}]{0,9}\p{Nd}){4,}/gu;
const BETWEEN_DIGITS = /(?<=\p{Nd})\P{Nd}+/gu;
/**
 * Three digits with more behind them, two in front of the last three of five, as in $25·000, or the
 * place before the letters of 800-FLOWERS.
 */
const LONG_NUMBER =
  /(?<!\p{Nd})\p{Nd}{2}(?=\p{Nd}{3}(?!\p{Nd}))|\p{Nd}{3}(?=\p{Nd}{2})|(?<=\p{Nd}{3}[ ().-]{0,3})(?=(?:\p{Lu}[ -]?){7})/gu;
/** The first digit of a short number behind a word that makes a phone number of it. */
const SHORT_NUMBER = /(?<=\b(?:call|dial|ring|hotline|emergency)\W{0,3})\d(?=\d\d)/gi;

/** Somebody else's text without what nobody sees, and with one sign for every line end. */
export const visible = (text: string): string =>
  text.toWellFormed().replace(LINE_END, "\n").replace(UNSEEN, "");

/**
 * Somebody else's text without what nobody sees, and with a sign in every address, link and phone
 * number that keeps a mail app from making a link of it.
 */
export const inert = (text: string): string =>
  visible(text)
    .normalize("NFKC")
    .replace(LINK_SIGN, "[$&]")
    .replace(PHONE_NUMBER, (number) => number.replace(BETWEEN_DIGITS, "$&·"))
    .replace(LONG_NUMBER, "$&·")
    .replace(SHORT_NUMBER, "$&·");
