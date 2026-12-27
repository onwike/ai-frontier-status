import { describe, expect, test } from "vitest";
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
