import { createHash } from "node:crypto";
import { dirname, join } from "node:path/posix";
import { Marked } from "marked";

export const GUIDE = "docs/deployment.md";
export const PDF = "docs/deployment.pdf";
const FILES = "https://github.com/onwike/ai-frontier-status/blob/HEAD/";

/** The guide as a page to print. A link to a file of the repository leads to it on GitHub. */
export function guidePage(text: string, style: string): string {
  const body = new Marked()
    .parse(text, { async: false })
    .replace(
      /href="(?!https:)([^"]+)"/g,
      (_, path: string) => `href="${FILES}${join(dirname(GUIDE), path)}"`,
    );
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>AI Frontier Status: Deployment guide</title>
<style>${style}</style>
${body}
</html>`;
}

/** The line behind the end of the PDF that names the text it was printed from. A PDF reader passes over it. */
export const stampOf = (text: string): string =>
  `% ${GUIDE} ${createHash("sha256").update(text).digest("hex")}\n`;
