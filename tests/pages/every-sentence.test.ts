import { describe, expect, test } from "vitest";
import type { Look } from "../../src/looks/look.ts";
import { COPY } from "../../src/pages/copy.ts";
import type { PageData } from "../../src/pages/data.ts";
import type { Figure } from "../../src/pages/engineering.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import type { Headline } from "../../src/pages/sentences.ts";
import { pageAt } from "../../src/site/pages.ts";
import { boardOf, SIZES, STATES } from "./boards.ts";
import { faultsIn } from "./grammar.ts";
import { build, records, spending } from "./records.ts";
import { READER } from "./sample.ts";

const RECORDS = { ...records(), build: build(), spending: spending() };
/** The rules by their own lines, which stand in the names of links too. */
const RULES = Object.values(COPY.engineering.gates.rules.titles);
/** Hands back what a page has to say, in place of its markup. */
const READS = new Proxy({}, { get: () => (page: unknown) => page }) as Look;

const isFigure = (part: unknown): part is Figure =>
  typeof part === "object" && part !== null && "source" in part;
const isHeadline = (part: object): part is Headline => "marked" in part;

/** Every text of a page. A headline is one text, and so is a line with figures in it. */
function textsIn(part: unknown): string[] {
  if (typeof part === "string") return [part];
  if (typeof part !== "object" || part === null) return [];
  if (isHeadline(part)) return [`${part.lead} ${part.marked}`];
  if (isFigure(part)) return [part.text];
  const texts = Object.values(part).flatMap(textsIn);
  return Array.isArray(part) && part.some(isFigure) ? [texts.join("")] : texts;
}

/** The lines that stay the same whatever is on the board. */
const FIXED = new Set(textsIn(COPY).map((line) => line.replace(/[[\]]/g, "")));

const textsOf = (data: PageData, path: string): string[] => {
  const url = new URL(path, "https://status.example.com");
  const { address, draw } = pageAt(url, data, READER, {}, RECORDS);
  return textsIn([address, draw(READS)]).filter((text) => !FIXED.has(text));
};

const namesIn = ({ providers, platforms }: PageData["catalog"]): string[] =>
  [
    ...providers.flatMap(({ products, ...provider }) => [
      provider,
      ...products,
      ...products.flatMap(({ components }) => components),
    ]),
    ...platforms.flatMap(({ parts, ...platform }) => [platform, ...parts]),
  ].map(({ name }) => name);

test.each([
  ["a value is missing", "Live status for undefined: components, dependencies and incidents."],
  ["a space is too many", "Runs on Azure  and WorkOS."],
  ["a list is empty", "Runs on Azure and."],
  ["a list is empty", "Azure, WorkOS and."],
  ["a noun has the wrong number", "One providers reports normal operation."],
  ["a noun has the wrong number", "One of nine provider reports normal operation."],
  ["a noun has the wrong number", "1 providers, 7 platforms"],
  ["both or all is missing", "Two of two providers report normal operation."],
  ["both or all is missing", "All two went degraded within five minutes of Azure."],
  ["a verb has the wrong number", "One of nine providers report normal operation."],
  ["a verb has the wrong number", "Azure and WorkOS reports degraded performance."],
  ["a verb has the wrong number", "Azure and one provider that depend on it report outages."],
  ["a verb has the wrong number", "Azure and one provider that depends on it reports an outage."],
  ["a verb has the wrong number", "Two providers report an issue."],
  ["a verb has the wrong number", "Azure is at risk while WorkOS report degraded performance."],
  ["a verb has the wrong number", "Runs on Azure and use WorkOS for single sign-on."],
  ["a verb has the wrong number", "report degraded performance."],
  ["a full stop is missing", "Azure reports normal operation"],
  ["a full stop is missing", "Both went degraded within five minutes of Azure"],
  ["a number below 10 isn’t a word", "All 9 providers report normal operation."],
  ["a number below 10 isn’t a word", "Both went degraded within 5 minutes of Azure."],
])("the rules notice that %s: %s", (rule, text) => {
  expect(faultsIn(text, ["Azure", "WorkOS"])).toEqual([rule]);
});

describe.each(SIZES)("with %i on the board, every page says it right", (size) => {
  test.each(Object.keys(STATES))("%s", (state) => {
    const data = boardOf(size, state);
    const { providers } = data.catalog;
    const names = [...namesIn(data.catalog), ...RULES];
    // The other providers have had their turn on a smaller board.
    const last = `/${providers.at(-1)?.id ?? ""}`;
    const paths = pathsOf(data.catalog).filter(
      (path) => !path.startsWith("/provider-") || path.startsWith(last),
    );
    const wrong = paths.flatMap((path) =>
      textsOf(data, path).flatMap((text) =>
        faultsIn(text, names).map((rule) => `${path}: ${rule}: ${text}`),
      ),
    );
    expect(wrong).toEqual([]);
  });
});
