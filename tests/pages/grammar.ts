import { NUMBER_WORDS } from "../../src/domain/posture.ts";

/** Stands in for each name, so that the rules see the sentence around it alone. */
const NAME = "¤";
const COUNT = `(?:${NUMBER_WORDS.slice(1).join("|")}|\\d[\\d,]*)`;
const THING = "(?:provider|product|platform|component)";
const A_LIST = `${NAME}(?:, ${NAME})* and ${NAME}`;

/** What can stand before a verb, and whether it's one thing alone. The first that fits counts. */
const SUBJECTS: readonly (readonly [words: RegExp, isOne: boolean])[] = (
  [
    [`${NAME} and ${COUNT} ${THING}s?`, false],
    [A_LIST, false],
    [`(?:no|one|one of ${COUNT}) ${THING}s?(?: on this board)?`, true],
    [`${NAME}|(?:${NAME}’s|the) latest reading|what it`, true],
    [`(?:both|which|(?:all |${COUNT} of )?${COUNT}) ${THING}s`, false],
  ] as const
).map(([words, isOne]) => [new RegExp(`(?:^|\\W)(?:${words}) $`, "i"), isOne]);
/** A word right after a slash belongs to an address. */
const VERBS = /(?<!\/)\b(?:is|are|has|have|reports?|runs?|uses?)\b/g;
const FOR_ONE = /^(?:is|has|reports|runs|uses)$/;

const RULES: Readonly<Record<string, (sentence: string) => boolean>> = {
  "a value is missing": (text) => /undefined|null|NaN|Infinity|\[object/.test(text),
  "a space is too many": (text) => /\s\s|^\s|\s$|\s[.,:;]/.test(text),
  "a list is empty": (text) => /,[,.]|\b(?:and|of|for|while|uses)[.,]|: ?\.?$|^[’,.]/.test(text),
  "a noun has the wrong number": (text) =>
    matches(text, `\\b(${COUNT}|no|both) ${THING}(s?)\\b`).some(
      ([count = "", ending]) => /^(?:one|1|no)$/i.test(count) !== (ending === ""),
    ),
  "both or all is missing": (text) => /\b(\w+) of \1\b|\ball (?:one|two|1|2)\b/i.test(text),
  "a verb has the wrong number": (text) => !verbsAgree(text),
  "a full stop is missing": (text) =>
    (text.search(VERBS) >= 0 || text.includes(" went ")) && !text.endsWith("."),
  // A greater number beside it makes numerals of both.
  "a number below 10 isn’t a word": (text) => {
    const counts = matches(text, `\\b(\\d[\\d,]*) (?:of|minutes|${THING}s?)\\b`).map(Number);
    return text.endsWith(".") && counts.length > 0 && Math.max(...counts) < 10;
  },
};

/** The rules that a text breaks. The names in it can be anything. */
export function faultsIn(text: string, names: readonly string[]): string[] {
  const known = names.toSorted((one, other) => other.length - one.length).join("|");
  const plain = text.replace(new RegExp(`(?<![\\w-])(?:${known})(?![\\w-])`, "g"), NAME);
  const sentences = plain.split(/(?<=\.) /);
  return Object.entries(RULES).flatMap(([rule, isBroken]) =>
    sentences.some(isBroken) ? [rule] : [],
  );
}

/** What the brackets of a pattern catch, for each place where it fits. */
const matches = (text: string, pattern: string): (string | undefined)[][] =>
  Array.from(text.matchAll(new RegExp(pattern, "gi")), ([, ...caught]) => caught);

function verbsAgree(sentence: string): boolean {
  const relatives = matches(sentence, `\\b(${COUNT}) ${THING}s? that depend(s?)\\b`);
  if (relatives.some(([count = "", ending]) => /^one$/i.test(count) !== (ending === "s"))) {
    return false;
  }
  return [...sentence.matchAll(VERBS)].every(({ 0: verb, index }) => {
    const before = sentence.slice(0, index).replace(/that depends? on it $/, "");
    // "Runs on Azure and uses WorkOS." speaks of one provider or one product.
    const isAboutOne = /^(?:runs|uses) /i.test(sentence) || undefined;
    const isOne = SUBJECTS.find(([words]) => words.test(before))?.[1] ?? isAboutOne;
    const object = /^\w+ (an )?(?:issue|outage)/.exec(sentence.slice(index));
    return isOne === FOR_ONE.test(verb) && (object === null || isOne === Boolean(object[1]));
  });
}
