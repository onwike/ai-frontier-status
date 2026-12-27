import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
const read = (file: string): string => readFileSync(file, "utf8");

test("every import leads to a file of this repository or to a package", () => {
  const elsewhere = files
    .filter((file) => file.endsWith(".ts"))
    .flatMap((file) => {
      const paths = read(file).matchAll(/(?:from|import)[\s(]+"(\.[^"?]*)/g);
      return [...paths].map(([, path = ""]) => join(dirname(file), path));
    })
    .filter((path) => !files.includes(path));
  expect(elsewhere).toEqual([]);
});

test("every package comes from the public registry", () => {
  const { packages } = JSON.parse(read("package-lock.json")) as {
    packages: Record<string, { resolved?: string }>;
  };
  for (const [name, { resolved }] of Object.entries(packages)) {
    if (name !== "") expect(resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
  }
});
