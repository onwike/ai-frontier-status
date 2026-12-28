import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { COPY } from "../../src/pages/copy.ts";
import { records } from "../pages/records.ts";
import { deadLinks, matches, read } from "./markdown.ts";

const README = read("README.md");

test("every link leads to a file, and one leads to each runbook", () => {
  expect(deadLinks("README.md")).toEqual([]);
  expect(matches(README, /\]\(docs\/runbooks\/([\w-]+\.md)\)/g).toSorted()).toEqual(
    readdirSync("docs/runbooks").toSorted(),
  );
});

test("each kind of alarm has a row with its runbook", () => {
  const [kinds = ""] = matches(read("src/collector/watchdog.ts"), /\bkind: (".+");/g);
  const rows = Array.from(
    README.matchAll(/^\| The alarm `(.+?)` .+\((\S+)\) +\|$/gm),
    ([, kind, runbook]) => [kind, runbook],
  );
  expect(rows.toSorted()).toEqual(
    matches(kinds, /"(.+?)"/g)
      .map((kind) => [kind, `docs/runbooks/${kind.replaceAll(" ", "-")}.md`])
      .toSorted(),
  );
});

test("the kind of alarm that shows only in the console is in the README", () => {
  const [kind = ""] = matches(read("src/collector/engineering.ts"), /kind <> '(.+?)'/g);
  expect(README).toContain(`and a \`${kind}\` in the operations console`);
});

test("the site answers at every address in the README", () => {
  const addresses = matches(README, /^\| `(\/[\w./-]+)/gm);
  const written = ["files", "index"].map((name) => read(`src/site/${name}.ts`)).join("");
  expect(addresses.length).toBeGreaterThan(0);
  for (const address of addresses) {
    const record = /^\/engineering\/(\w+)\.json$/.exec(address)?.[1];
    if (record === undefined) expect(written).toContain(`"${address}"`);
    else expect(Object.keys(records())).toContain(record);
  }
});

test("the commands and words in the README are in the code", () => {
  const scripts = matches(README, /`node ([\w./-]+)/g);
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.filter((script) => !existsSync(script))).toEqual([]);
  const [usage = ""] = matches(read("tools/bin/smoke-test.ts"), /: (node .+) \*\//g);
  expect(README).toContain(`\`${usage}\``);
  const { name, processor } = COPY.engineering.reliability;
  for (const word of [name, processor.heading, COPY.console.diagnostics.heading])
    expect(README).toContain(`**${word}**`);
});
