import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

/** The commands in the code blocks. A pipe leads to the next one, and a backslash continues a line. */
export const commandsIn = (text: string): string[] =>
  blocksOf(text, "sh").flatMap((block) =>
    block
      .trim()
      .replace(/\\\n\s*/g, "")
      .split(/\s*\n\s*| \| /),
  );

/** The headings of a document as GitHub writes them in an address. */
const headingsIn = (text: string): string[] =>
  matches(text, /^#+ (.+)$/gm).map((heading) => heading.toLowerCase().replaceAll(" ", "-"));

/** The links of a document that lead to no file of the repository, or to no heading in one. */
export const deadLinks = (path: string): string[] =>
  matches(read(path), /\]\(([^)]+)\)/g).filter((href) => {
    if (href.startsWith("https://")) return false;
    const [file = "", heading] = join(dirname(path), href).split("#");
    if (!existsSync(file)) return true;
    return heading !== undefined && !headingsIn(read(file)).includes(heading);
  });
