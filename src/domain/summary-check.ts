import { MOST_NAMES, NUMBER_WORDS, type Posture, type Rated } from "./posture.ts";

const MAX_LENGTH = 320;
const MAX_SENTENCES = 2;

const BE = "(?:is|are)(?: currently| now)?";
const VERB = `(?:${BE} |currently |now )?(?:reports?|reporting|shows?|showing|has|have|experiencing)`;

/** The words that end a clause, with the state that each one claims. */
const CLAIMS: readonly (readonly [Rated, string])[] = [
  ["Operational", `${VERB} normal operation|${BE} (?:operational|operating normally)`],
  ["Degraded", `${VERB} degraded performance`],
  ["Down", `${VERB} (?:an outage|outages)|${BE} down`],
];

/** A number as the board writes it: a word up to nine, and a numeral from 10. */
const NUMBER = `(${NUMBER_WORDS.slice(1).join("|")}|[1-9]\\d+)`;

type Subject =
  | { name: string }
  /** So many out of a total. */
  | { count: number; total: number }
  /** Every one that the text neither names nor counts, with their number when the text gives it. */
  | { others: number | null };

interface Claim {
  subjects: Subject[];
  state: Rated;
}

/**
 * Why a summary may not go out, or null when it may. A summary consists of clauses that name their
 * subjects and claim one state for them. Each claim has to match the board, and everything in trouble
 * has to be named, or counted once the names no longer fit.
 */
export function objection(text: string, posture: Posture): string | null {
  if (text.length > MAX_LENGTH) return "too long";
  const claims = readClaims(text, posture);
  if (claims === null) return "not in a form that can be checked";

  const { items, platforms } = posture;
  const told = claims.flatMap(({ subjects, state }) => subjects.map((s) => ({ ...s, state })));
  const said = told.flatMap((claim) => ("name" in claim ? [claim.name] : []));
  const names = new Set(said);
  if (names.size < said.length) return "a name that comes twice";
  const unnamed = items.filter(({ name }) => !names.has(name));
  const counted = new Set(told.flatMap((claim) => ("count" in claim ? [claim.state] : [])));
  const others = unnamed.filter(({ state }) => !counted.has(state));
  const withState = (state: Rated) => items.filter((item) => item.state === state).length;
  const holds = ({ subjects, state }: Claim): boolean =>
    subjects.every((subject) => {
      if ("name" in subject) {
        const meant = [...items, ...platforms].filter(({ name }) => name === subject.name);
        return meant.every((item) => item.state === state);
      }
      if ("others" in subject) {
        const right =
          subject.others === null ? others.length > 0 : subject.others === others.length;
        return right && others.every((item) => item.state === state);
      }
      // The number covers everything in that state, so no other subject can stand beside it.
      const { count, total } = subject;
      return subjects.length === 1 && count === withState(state) && total === items.length;
    });
  if (!claims.every(holds)) return "a claim that the board doesn't hold";

  const enough = (state: Rated) => counted.has(state) && withState(state) > MOST_NAMES;
  const missing =
    unnamed.some(({ state }) => state !== "Operational" && !enough(state)) ||
    platforms.some(({ name }) => !names.has(name));
  return missing ? "something in trouble is missing" : null;
}

/** The claims of a text, or null when any part of it isn't one. */
function readClaims(text: string, { kind, items, platforms }: Posture): Claim[] | null {
  let place = 0;
  /** Moves past the pattern and returns its groups, or stays in place and returns null. */
  const take = (pattern: string): string[] | null => {
    const expected = new RegExp(pattern, "iy");
    expected.lastIndex = place;
    const found = expected.exec(text);
    if (found) place = expected.lastIndex;
    return found?.slice(1) ?? null;
  };
  const longestFirst = [...items, ...platforms]
    .map(({ name }) => name)
    .toSorted((a, b) => b.length - a.length);
  const takeName = (): Subject | null => {
    const start = place;
    take("the ");
    const name = longestFirst.find((candidate) => text.startsWith(candidate, place));
    place = name === undefined ? start : place + name.length;
    return name === undefined ? null : { name };
  };
  const takeGroup = (): Subject | null => {
    const total = items.length;
    const noun = `${kind}s?`;
    if (take(`all ${noun}`)) return { count: total, total };
    if (take(`both ${noun}`)) return { count: 2, total: 2 };
    const all = take(`all ${NUMBER} ${noun}`);
    if (all) return { count: numberOf(all[0]), total: numberOf(all[0]) };
    const share = take(`${NUMBER} of (?:the )?${NUMBER} ${noun}`);
    if (share) return { count: numberOf(share[0]), total: numberOf(share[1]) };
    const rest = take(`(?:(?:all )?(?:the )?other (?:${NUMBER} )?|${NUMBER} other )${noun}`);
    if (rest) return { others: rest[0] || rest[1] ? numberOf(rest[0] ?? rest[1]) : null };
    const some = take(`${NUMBER} ${noun}`);
    return some && { count: numberOf(some[0]), total };
  };
  const takeClaim = (): Claim | null => {
    const subjects: Subject[] = [];
    do {
      const subject = takeName() ?? takeGroup();
      if (subject === null) return null;
      subjects.push(subject);
    } while (take(", and |, | and "));
    const state = CLAIMS.find(([, words]) => take(` (?:${words})`))?.[0];
    return state === undefined ? null : { subjects, state };
  };

  const claims: Claim[] = [];
  for (let sentence = 1; sentence <= MAX_SENTENCES; sentence += 1) {
    do {
      const claim = takeClaim();
      if (claim === null) return null;
      claims.push(claim);
    } while (take(",? (?:while|and|but|with) "));
    if (!take("\\.")) return null;
    if (place === text.length) return claims;
    if (!take(" ")) return null;
  }
  return null;
}

function numberOf(text = ""): number {
  const word = NUMBER_WORDS.indexOf(text.toLowerCase());
  return word === -1 ? Number(text) : word;
}

/** Whether a summary says the facts. */
export const saysFacts = (text: string, facts: readonly string[]): boolean =>
  text.length < facts.length;
