import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { readmeFacts, renderReadme } from "../tools/readme.ts";

const readme = readFileSync(join(import.meta.dirname, "../README.md"), "utf8");

test("the generated parts of the README match the repository (run npm run readme)", () => {
  expect(renderReadme(readme, readmeFacts())).toBe(readme);
});

test("a new claim replaces the old one, and the text around it stays", () => {
  const text = "Before\n<!-- generated:a -->old<!-- /generated:a -->\nAfter";
  expect(renderReadme(text, { a: "new" })).toBe(
    "Before\n<!-- generated:a -->\n\nnew\n\n<!-- /generated:a -->\nAfter",
  );
});

test("a marker without a fact fails, and so does a fact without a marker", () => {
  const text = "<!-- generated:a --><!-- /generated:a -->";
  expect(() => renderReadme(text, {})).toThrow("unknown part: a");
  expect(() => renderReadme(text, { a: "x", b: "y" })).toThrow("no part for: b");
});
