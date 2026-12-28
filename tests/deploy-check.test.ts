import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";
import { openAddresses, type Deploy } from "../tools/deploy-check.ts";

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
    for (const name of ["admin", "collector"]) {
      cpSync(`wrangler.${name}.jsonc`, join(folder, `wrangler.${name}.jsonc`));
    }
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });
  const run = () => {
    const { status, stdout } = spawnSync(process.execPath, [command], {
      encoding: "utf8",
      cwd: folder,
    });
    return [status, stdout];
  };
  const change = (old: string, next: string) => {
    const file = join(folder, "wrangler.admin.jsonc");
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
