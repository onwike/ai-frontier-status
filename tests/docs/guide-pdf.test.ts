import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { GUIDE, guidePage, PDF, stampOf } from "../../tools/guide-pdf.ts";
import { matches, read } from "./markdown.ts";

const page = guidePage(read(GUIDE), "p { margin: 0 }");

test("the PDF was printed from the guide as it stands, and npm run print:guide prints it again", () => {
  const pdf = readFileSync(PDF, "latin1");
  expect(pdf.slice(0, 5)).toBe("%PDF-");
  expect(pdf.slice(pdf.lastIndexOf("%%EOF"))).toBe(`%%EOF\n${stampOf(read(GUIDE))}`);
});

test("another text has another stamp", () => {
  expect(stampOf("One step.")).not.toBe(stampOf("Two steps."));
});

test("the page to print has the title, the style and every heading, step and table of the guide", () => {
  expect(page).toContain("<title>AI Frontier Status: Deployment guide</title>");
  expect(page).toContain("p { margin: 0 }");
  const count = (pattern: RegExp, text = page) => text.match(pattern)?.length ?? 0;
  expect(count(/<h\d>/g)).toBe(count(/^#+ /gm, read(GUIDE)));
  expect(count(/<table>/g)).toBe(count(/^\s*\| -+ \|/gm, read(GUIDE)));
  expect(count(/<pre>/g)).toBe(count(/^\s*```\w+$/gm, read(GUIDE)));
  expect(count(/<ol/g)).toBeGreaterThan(0);
});

test("each link on the page to print has a full address", () => {
  const links = matches(page, /href="([^"]*)"/g);
  expect(links.filter((href) => !href.startsWith("https://"))).toEqual([]);
  expect(links).toContain(
    "https://github.com/onwike/ai-frontier-status/blob/HEAD/docs/architecture.md",
  );
  expect(links).toContain(
    "https://github.com/onwike/ai-frontier-status/blob/HEAD/.github/workflows/deploy.yml",
  );
});
