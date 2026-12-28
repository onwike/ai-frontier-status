import { globSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { chart } from "../../src/looks/chart/look.ts";
import { document } from "../../src/looks/document.ts";
import { html } from "../../src/looks/html.ts";
import type { Look } from "../../src/looks/look.ts";
import { operationsConsole } from "../../src/looks/orbit/console.ts";
import { orbit } from "../../src/looks/orbit/look.ts";
import { consolePage, type ConsoleData } from "../../src/pages/console.ts";
import { frameOf } from "../../src/pages/frame.ts";
import { pathsOf } from "../../src/pages/paths.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { pageAt } from "../../src/site/pages.ts";
import { READER } from "../pages/sample.ts";
import { changesOf, fileOf, inBoth, linesOf, type Part } from "./lines.ts";
import { AROUND, BUSY, CONSOLE, RANGES, SITUATIONS, USUAL, type Given } from "./situations.ts";

// After a change of the words, npx vitest run --project node tests/wording -u writes the files anew.

const SITE = "https://status.example.com";
const PATHS = [...pathsOf(SEED_CATALOG), "/missing"];
const cards = Object.fromEntries(PATHS.map((path) => [path, "/a.png"]));
const ASSETS = { style: "/a.css", font: "/a.woff2", icon: "/a.svg", script: "/a.js", cards };

/** What an address says, in one look or in both. */
function linesAt(looks: readonly Look[], at: string, given: Partial<Given> = {}): string[] {
  const { data, recorded, owner, version, contact, hasPipeline } = { ...USUAL, ...given };
  const url = new URL(at, SITE);
  const { address, draw } = pageAt(url, data, READER, owner, recorded, contact, hasPipeline);
  const frame = frameOf(data, READER, { owner, version }, address);
  const place = { origin: SITE, path: address.path };
  const [first = [], second] = looks.map((look) => {
    const text = document(frame, ASSETS, place, look.frame(frame, draw(look)));
    return linesOf(text.match(/^.*<\/head>|<main.*<\/main>/gs)?.join("") ?? "");
  });
  return second ? inBoth(first, second) : first;
}

/** Each address as usual, and what every situation changes there. A range changes the Live board of 24 hours. */
const partsOf = (looks: readonly Look[], addresses: readonly string[]): Part[] =>
  addresses.flatMap((at): Part[] => {
    const [page = ""] = at.split("?");
    const usual = linesAt(looks, at);
    return [
      [at, page === at ? usual : changesOf(linesAt(looks, page), usual)],
      ...SITUATIONS.filter(({ paths }) => paths.includes(at)).map(({ when, given }): Part => {
        const before = page === at ? usual : linesAt(looks, page, given);
        return [`${at} when ${when}`, changesOf(before, linesAt(looks, at, given))];
      }),
    ];
  });

/** Each look lays out these pages in its own way, so they have a file for each look. */
const APART = { "live-board": ["/", ...RANGES], providers: ["/providers"] };
const TOGETHER = PATHS.filter((path) => !Object.values(APART).flat().includes(path));
const FILES: readonly (readonly [string, readonly Look[], readonly string[]])[] = [
  ...Object.entries(APART).flatMap(([file, addresses]) => [
    [`${file}-chart`, [chart], addresses] as const,
    [`${file}-orbit`, [orbit], addresses] as const,
  ]),
  // The pages below an address share its file.
  ...[...Map.groupBy(TOGETHER, (path) => path.split("/")[1] ?? "")].map(
    ([file, paths]) => [file, [chart, orbit], paths] as const,
  ),
];

test.each(FILES)("%s.txt has every line of its pages", async (file, looks, addresses) => {
  await expect(fileOf(partsOf(looks, addresses))).toMatchFileSnapshot(`${file}.txt`);
});

/** What stands around the page at a path. */
function linesAround(path: string, given: Partial<Given> = {}): string[] {
  const { data, owner, version } = { ...USUAL, ...given };
  const frame = frameOf(data, READER, { owner, version }, { path, name: "", description: "" });
  const drawn = (look: Look) => linesOf(look.frame(frame, html``).text);
  return inBoth(drawn(chart), drawn(orbit));
}

test("frame.txt has the lines around every page, and the words that the styles add", async () => {
  const usual = linesAround("/");
  for (const path of PATHS) expect(linesAround(path)).toEqual(usual);
  const parts: Part[] = [
    ["Around every page", usual],
    ...Object.entries(AROUND).map(([when, given]): Part => [
      `Around every page when ${when}`,
      changesOf(usual, linesAround("/", given)),
    ]),
    ["Words that the styles add", inBoth(addedIn("chart"), addedIn("orbit"))],
  ];
  await expect(fileOf(parts)).toMatchFileSnapshot("frame.txt");
});

/** The words in the styles of a look, each behind the elements that it stands beside. */
const addedIn = (look: string): string[] =>
  globSync(["src/looks/*.css", `src/looks/${look}/*.css`])
    .toSorted()
    .flatMap((file) => [
      ...readFileSync(file, "utf8").matchAll(/([^{};]+)\{[^{}]*[^-]content: (?!"")([^;]+);/g),
    ])
    .map(([, beside = "", words = ""]) => `${beside.trim()} | ${words}`);

test("console.txt has every line of the console", async () => {
  const says = (data: ConsoleData, isOlder = false) =>
    linesOf(operationsConsole(consolePage(data, READER, isOlder), SITE).text);
  const usual = says(BUSY);
  const parts: Part[] = [
    ["The console", usual],
    ...Object.entries(CONSOLE).map(([when, data]): Part => [
      `The console when ${when}`,
      changesOf(usual, says(data)),
    ]),
    ["The console when it shows older submissions", changesOf(usual, says(BUSY, true))],
  ];
  await expect(fileOf(parts)).toMatchFileSnapshot("console.txt");
});

const found = readdirSync(import.meta.dirname).filter((file) => file.endsWith(".txt"));

test("every page has a file, and every file has a page", () => {
  const known = [...FILES.map(([file]) => file), "frame", "console", "script"];
  expect(found.toSorted()).toEqual(known.map((file) => `${file}.txt`).toSorted());
});

test("only the About page speaks in the first person", () => {
  const speaking = found.filter((file) =>
    /\b(?:I|[Ww]e|[Mm]y|[Oo]ur)\b/.test(readFileSync(`${import.meta.dirname}/${file}`, "utf8")),
  );
  expect(speaking).toEqual(["about.txt"]);
});
