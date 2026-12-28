import { readFileSync } from "node:fs";

/** The text of a file, by its path from the root of the repository. */
export const read = (path: string): string => readFileSync(path, "utf8");

/** What the first group of a pattern finds, from the start of a text to its end. */
export const matches = (text: string, pattern: RegExp): string[] =>
  Array.from(text.matchAll(pattern), ([, found = ""]) => found);

/** What stands in the code blocks of one language. */
export const blocksOf = (text: string, language: string): string[] =>
  matches(text, /```(\w+\n[\s\S]*?)```/g).flatMap((block) =>
    block.startsWith(`${language}\n`) ? [block.slice(language.length + 1)] : [],
  );
