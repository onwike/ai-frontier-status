import { inWords, NUMBER_WORDS, type Posture, type Rated } from "./posture.ts";

const MAX_LENGTH = 320;
const MAX_SENTENCES = 2;

/** The words that end a claim, with the state each one gives. */
const CLAIMS: readonly [RegExp, Rated][] = [
  [/\b(normal operation|operating normally|operational)\b/gi, "Operational"],
  [/\bdegraded performance\b/gi, "Degraded"],
  [/\b(an outage|outages|down)\b/gi, "Down"],
  [/\bunknown\b/gi, "Unknown"],
];

/** Every other word a summary may use, apart from names and numbers. */
const PLAIN_WORDS = new Set(
  `a all and are as both component components current currently has have is its latest now of official operate
   operates other page pages platform platforms provider providers report reporting reports show showing
   shows state status the their while with s`.split(/\s+/),
);

/**
 * Why a summary may not go out, or null when it may. Each name and count in it has to match the state
 * claimed for it, everything in trouble has to be there, and any word outside the lists rejects it.
 */
export function objection(text: string, posture: Posture): string | null {
  if (text.length > MAX_LENGTH) return "too long";
  const named = [...posture.items, ...posture.platforms];
  const tokens = tokenized(
    text,
    named.map(({ name }) => name),
  );
  if (tokens === null) return "unknown word or character";
  const sentences = tokens.filter((token) => token === ".").length;
  if (tokens.at(-1) !== "." || sentences > MAX_SENTENCES) return "not one or two sentences";

  const countOf = (state: Rated) => posture.items.filter((item) => item.state === state).length;
  const told = new Set<string>();
  let subjects: string[] = [];
  for (const token of tokens) {
    if (token === ".") {
      if (subjects.length > 0) return "a sentence without a state";
    } else if (token.startsWith("state:")) {
      const state = token.slice("state:".length) as Rated;
      if (subjects.length === 0) return "a state without a subject";
      for (const subject of subjects) {
        const wrong = subject.startsWith("name:")
          ? named[Number(subject.slice("name:".length))]?.state !== state
          : Number(subject.slice("count:".length)) !== countOf(state);
        if (wrong) return "a claim that the board doesn't hold";
        told.add(subject.startsWith("name:") ? subject : `state:${state}`);
      }
      subjects = [];
    } else if (token.startsWith("total:")) {
      if (Number(token.slice("total:".length)) !== posture.items.length) return "a wrong total";
    } else subjects.push(token);
  }
  const untold = named.some(
    ({ state }, index) =>
      state !== "Operational" &&
      !told.has(`name:${String(index)}`) &&
      !(index < posture.items.length && told.has(`state:${state}`)),
  );
  return told.size === 0 || untold ? "something in trouble is missing" : null;
}

/** The names, counts, states and full stops of a text in their order, or null for anything unknown. */
function tokenized(text: string, names: readonly string[]): string[] | null {
  const marks: string[] = [];
  const mark = (token: string) => ` <${String(marks.push(token) - 1)}> `;
  if (/[<>]/.test(text)) return null;
  let rest = text;
  const longestFirst = names.map((name, index) => ({ name, index }));
  longestFirst.sort((a, b) => b.name.length - a.name.length);
  for (const { name, index } of longestFirst) {
    const literal = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = new RegExp(`(?<![\\w<])${literal}(?![\\w>])`, "g");
    rest = rest.replace(whole, () => mark(`name:${String(index)}`));
  }
  for (const [claim, state] of CLAIMS) rest = rest.replace(claim, () => mark(`state:${state}`));
  const total = `(?:${NUMBER_WORDS.join("|")}|\\d+)`;
  rest = rest.replace(new RegExp(`\\bof(?: the)? (${total})\\b`, "gi"), (_, count: string) =>
    mark(`total:${String(numberOf(count) ?? -1)}`),
  );
  rest = rest.replace(
    new RegExp(`\\ball(?: the)? (${total})\\b`, "gi"),
    (_, count: string) =>
      mark(`total:${String(numberOf(count) ?? -1)}`) +
      mark(`count:${String(numberOf(count) ?? -1)}`),
  );
  const tokens: string[] = [];
  for (const [part] of rest.matchAll(/<\d+>|\w+|\S/g)) {
    const count = numberOf(part);
    if (part.startsWith("<")) tokens.push(marks[Number(part.slice(1, -1))] ?? "");
    else if (part === ".") tokens.push(part);
    else if (count !== null) tokens.push(`count:${String(count)}`);
    else if (part.toLowerCase() === "both") tokens.push("count:2");
    else if (!/^[,’']$/.test(part) && !PLAIN_WORDS.has(part.toLowerCase())) return null;
  }
  return tokens;
}

/** A number as the board writes it: a word up to nine, and a numeral from 10. */
function numberOf(text: string): number | null {
  const count = /^\d+$/.test(text) ? Number(text) : NUMBER_WORDS.indexOf(text.toLowerCase());
  return count >= 0 && inWords(count) === text.toLowerCase() ? count : null;
}
