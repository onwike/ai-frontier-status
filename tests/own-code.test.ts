import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ESLint } from "eslint";
import ts from "typescript";
import { expect, test } from "vitest";

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
const read = (file: string): string => readFileSync(file, "utf8");

test("every import leads to a file of this repository, to a package or to the runtime", () => {
  const { devDependencies } = JSON.parse(read("package.json")) as {
    devDependencies: Record<string, string>;
  };
  const isKnown = (path: string, file: string): boolean => {
    if (path.startsWith(".")) return files.includes(join(dirname(file), path.replace(/\?.*/, "")));
    const [scope = "", name = ""] = path.split("/");
    const isPackage = (scope.startsWith("@") ? `${scope}/${name}` : scope) in devDependencies;
    return isPackage || /^(node|cloudflare):/.test(path);
  };
  const elsewhere = files
    .filter((file) => /\.[jt]s$/.test(file))
    .flatMap((file) => {
      const { importedFiles } = ts.preProcessFile(read(file));
      return importedFiles.map(({ fileName }) => fileName).filter((path) => !isKnown(path, file));
    });
  expect(elsewhere).toEqual([]);
});

test("no other repository is a part of this one", () => {
  expect(files).not.toContain(".gitmodules");
});

test("every package comes from the public registry", () => {
  const { packages } = JSON.parse(read("package-lock.json")) as {
    packages: Record<string, { resolved?: string }>;
  };
  for (const [name, { resolved }] of Object.entries(packages)) {
    if (name !== "") expect(resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
  }
});

test("the linter refuses SQL that is put together from parts", async () => {
  const linter = new ESLint({ ruleFilter: ({ ruleId }) => ruleId === "no-restricted-syntax" });
  const accepts = async (code: string) => {
    const [result] = await linter.lintText(code, { filePath: "src/collector/store.ts" });
    return result?.errorCount === 0;
  };
  expect(await accepts("db.prepare(`DELETE FROM states`);")).toBe(true);
  for (const joined of [
    "db.prepare(`${start} states`);",
    "db.prepare(start + table);",
    "const query = `DELETE FROM ${table}`;",
    'const query = "DELETE FROM " + table;',
    "const query = `DELETE FROM ` + table;",
  ]) {
    expect(await accepts(joined), joined).toBe(false);
  }
});
