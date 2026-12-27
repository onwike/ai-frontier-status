import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  candidatesIn,
  fitsList,
  hashOf,
  listEntry,
  parseHashList,
} from "../../tools/gates/hash-list.ts";

const finds = (line: string, value: string): boolean =>
  [...candidatesIn(line)].some((candidate) => hashOf(candidate) === listEntry(value));

test.each([
  ["mail A.Person+news@Example.com today", "a.person@example.com"],
  ["a.person at example dot com", "a.person@example.com"],
  ["a.person [at] example [dot] com", "a.person@example.com"],
  ["?to=a.person%40example.com&x=1", "a.person@example.com"],
  ["const paperKite = 1", "paper kite"],
  ["paper-kite", "Paper Kite"],
  ["paperkite", "paper kite"],
  ["one paper kite, flying", "paper kite"],
  ["call +1 (555) 0100", "15550100"],
  ["const myPaperKite = 1", "paper kite"],
  ["12 McArthur Road", "12 mcarthur road"],
  ["M\u00fcller", "Mu\u0308ller"],
  ["Mu\u0308ller", "M\u00fcller"],
])("%j holds a listed value", (line, value) => {
  expect(finds(line, value)).toBe(true);
});

test("Gmail addresses match whatever dots they're written with", () => {
  const spelled = ["some", "one"].join(".") + "@" + "gmail.com";
  const plain = ["some", "one"].join("") + "@" + "googlemail.com";
  expect(listEntry(spelled)).toBe(listEntry(plain));
});

test("a line without the value doesn't match", () => {
  expect(finds("a paper and a kite", "paper kite")).toBe(false);
});

test("a list takes only what a gate can find again", () => {
  const values = [" a.person@example.com ", "+15555550100", "12 McArthur Road"];
  for (const value of values) expect(fitsList(value)).toBe(true);
  const refused = [
    "+1 555 555 0100",
    "12 Long Example Street",
    "A Person <a.person@example.com>",
    "a.person@example.com, 5555550100",
  ];
  for (const value of refused) expect(fitsList(value)).toBe(false);
});

test("the command prints one hash for each value it takes", () => {
  const command = join(import.meta.dirname, "../../tools/bin/hash-values.ts");
  const input = "a.person@example.com\n+1 555 555 0100\n5555550100\n\nafter the end\n";
  const result = spawnSync(process.execPath, [command], { encoding: "utf8", input });
  const entries = ["a.person@example.com", "5555550100"].map(listEntry);
  expect(result.stdout).toBe(entries.map((entry) => `${entry}\n`).join(""));
  expect(result.stderr).toMatch(/^1 read\nNot read\. .+\n2 read\n$/);
});

test("a stored list keeps its hashes and skips blank lines", () => {
  const hash = hashOf("value");
  expect(parseHashList(`\n${hash.toUpperCase()}\n\n`)).toEqual(new Set([hash]));
});

test("a bad line in a stored list fails, and the error gives its number alone", () => {
  expect(() => parseHashList("plain words")).toThrow(/^Line 1 of the stored list/);
  expect(() => parseHashList("plain words")).not.toThrow(/plain words/);
});
