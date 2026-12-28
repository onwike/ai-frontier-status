import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";
import { openAddresses, unsharedStorage, type Deploy } from "../tools/deploy-check.ts";

const WORKERS = ["site", "admin", "collector"];
const CLOSED: Deploy = { workers_dev: false, preview_urls: false };
const ADMIN: Deploy = { workers_dev: true, preview_urls: false };
const DOMAIN = { pattern: "console.example.com", custom_domain: true };
const ofAdmin = (deploy: Deploy) => openAddresses(deploy, CLOSED);

test.each(["", "preview"])("the Wrangler files pass in the environment %j", (env) => {
  const read = (name: string) => readConfig({ config: `wrangler.${name}.jsonc`, env });
  expect(openAddresses(read("admin"), read("collector"))).toEqual([]);
});

describe("the command", () => {
  const command = join(import.meta.dirname, "../tools/bin/deploy-check.ts");
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "deploy-check-"));
    for (const name of WORKERS) {
      cpSync(`wrangler.${name}.jsonc`, join(folder, `wrangler.${name}.jsonc`));
    }
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });
  const run = (...target: string[]) => {
    const { status, stdout } = spawnSync(process.execPath, [command, ...target], {
      encoding: "utf8",
      cwd: folder,
    });
    return [status, stdout];
  };
  const change = (old: string | RegExp, next: string, worker = "admin") => {
    const file = join(folder, `wrangler.${worker}.jsonc`);
    writeFileSync(file, readFileSync(file, "utf8").replace(old, next));
  };

  test("passes on the files as they are", () => {
    expect(run()).toEqual([0, "Deploy check: clean.\n"]);
  });

  test("fails for an admin with preview URLs, and names the environment", () => {
    change('"preview_urls": false', '"preview_urls": true');
    change('"preview": {', '"preview": { "preview_urls": false,');
    expect(run()).toEqual([1, "production: The admin has preview URLs on.\n"]);
  });

  test("looks at preview too", () => {
    change('"preview": {', '"preview": { "preview_urls": true,');
    expect(run()).toEqual([1, "preview: The admin has preview URLs on.\n"]);
  });

  describe("before a deploy", () => {
    const store = (id: string) => `"kv_namespaces": [{ "binding": "PAGES"${id} }]`;
    /** Production stands above preview in each file. */
    const give = (id: string, workers = WORKERS) => {
      for (const worker of workers) change(/"kv_namespaces": \[.*?\]/, store(id), worker);
    };

    test("fails while a Worker of production has no id for its storage", () => {
      give("");
      const lines = WORKERS.map((worker) => `production: The ${worker} has no id for PAGES.\n`);
      expect(run("")).toEqual([1, lines.join("")]);
      expect(run("preview")).toEqual([0, "Deploy check: clean.\n"]);
    });

    test("refuses a name that no environment has", () => {
      expect(run("production")).toEqual([1, "No environment has the name production.\n"]);
    });

    test("passes once production has one storage, and fails for two", () => {
      give(', "id": "1a2b"');
      expect(run("")).toEqual([0, "Deploy check: clean.\n"]);
      give(', "id": "3c4d"', ["site"]);
      expect(run("")).toEqual([1, "production: The Workers have different ids for PAGES.\n"]);
    });
  });
});

describe("the storage", () => {
  const storeAt = (id?: string): Deploy => ({ kv_namespaces: [{ binding: "PAGES", id }] });

  test("has one id in all the Workers that use it", () => {
    const other = { kv_namespaces: [{ binding: "OTHER", id: "3c4d" }] };
    expect(
      unsharedStorage({ site: storeAt("1a2b"), admin: storeAt("1a2b"), collector: other }),
    ).toEqual([]);
    expect(
      unsharedStorage({ site: storeAt("1a2b"), admin: storeAt("3c4d"), collector: {} }),
    ).toEqual(["The Workers have different ids for PAGES."]);
  });

  test("can't go without an id, whatever the other Workers have", () => {
    const line = "The admin has no id for PAGES.";
    expect(unsharedStorage({ admin: storeAt() })).toEqual([line]);
    expect(unsharedStorage({ site: storeAt("1a2b"), admin: storeAt("") })).toEqual([line]);
  });
});

describe("the admin", () => {
  test("can't have preview URLs, set or by default", () => {
    const line = "The admin has preview URLs on.";
    expect(ofAdmin({ ...ADMIN, preview_urls: true })).toEqual([line]);
    expect(ofAdmin({ workers_dev: true })).toEqual([line]);
  });

  test("keeps workers.dev only until it has a domain of its own", () => {
    const line = "The admin has workers.dev on beside a domain of its own.";
    expect(ofAdmin({ ...ADMIN, routes: [] })).toEqual([]);
    expect(ofAdmin({ ...ADMIN, routes: [DOMAIN] })).toEqual([line]);
    expect(ofAdmin({ ...ADMIN, route: DOMAIN })).toEqual([line]);
    expect(ofAdmin({ ...CLOSED, routes: [DOMAIN] })).toEqual([]);
  });
});

test("the collector can't have either address, set or by default", () => {
  const lines = ["The collector has workers.dev on.", "The collector has preview URLs on."];
  expect(openAddresses(ADMIN, { workers_dev: true, preview_urls: true })).toEqual(lines);
  expect(openAddresses(ADMIN, {})).toEqual(lines);
});
