/** The words that can join a fact to the one before it. */
const JOINTS = [" and ", ", and ", " while ", ", while "];
const MAX_SENTENCES = 2;

/**
 * Whether a summary says the facts in their order and nothing else. Each fact is a sentence of its own,
 * or a joint takes it into the sentence before.
 */
export function saysFacts(text: string, [first = "", ...others]: readonly string[]): boolean {
  const forms = others.reduce(
    (begun, fact) =>
      begun.flatMap((start) => [
        `${start} ${fact}`,
        ...JOINTS.map((joint) => start.slice(0, -1) + joint + inside(fact)),
      ]),
    [first],
  );
  return forms.includes(text) && text.split(". ").length <= MAX_SENTENCES;
}

/** A fact inside a sentence, where only a name keeps its capital letter. */
const inside = (fact: string): string =>
  fact.replace(/^(?:All|The) other|^[A-Z][a-z]+ of/, (words) => words.toLowerCase());
