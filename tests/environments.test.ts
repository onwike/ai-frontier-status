import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";

const FILES = readdirSync(".").filter((name) => /^wrangler\.\w+\.jsonc$/.test(name));

/** Each binding of a Worker with the name or the id of what it leads to. */
function bindingsOf(config: string, env?: string): Record<string, unknown> {
  const { d1_databases, r2_buckets, kv_namespaces, services, ai, version_metadata, vars } =
    readConfig({ config, ...(env !== undefined && { env }) });
  return Object.fromEntries([
    ...d1_databases.map(({ binding, database_name }) => [binding, database_name]),
    ...r2_buckets.map(({ binding, bucket_name }) => [binding, bucket_name]),
    ...kv_namespaces.map(({ binding, id }) => [binding, id]),
    ...(services ?? []).map(({ binding, service }) => [binding, service]),
    ...[ai, version_metadata].flatMap((one) => (one === undefined ? [] : [[one.binding, null]])),
    ...Object.entries(vars),
  ]) as Record<string, unknown>;
}

test.each(FILES)("%s gives preview every binding, and storage of its own", (file) => {
  const production = bindingsOf(file);
  const preview = bindingsOf(file, "preview");
  expect(Object.keys(preview).toSorted()).toEqual(Object.keys(production).toSorted());
  for (const [binding, target] of Object.entries(preview)) {
    if (target !== null)
      expect({ binding, target }).not.toEqual({ binding, target: production[binding] });
  }
});

test("the Workers of one environment use the same storage", () => {
  for (const env of [undefined, "preview"]) {
    const targets = new Map<string, unknown>();
    for (const [binding, target] of FILES.flatMap((file) =>
      Object.entries(bindingsOf(file, env)),
    )) {
      expect(targets.get(binding) ?? target).toEqual(target);
      targets.set(binding, target);
    }
  }
});

test.each([
  { name: "production", env: undefined, robots: "all" },
  { name: "preview", env: "preview", robots: "noindex" },
])("the console leads to the site of $name, and search engines read $robots", ({ env, robots }) => {
  const { ORIGIN, ROBOTS } = bindingsOf("wrangler.site.jsonc", env);
  expect(ROBOTS).toBe(robots);
  expect(new URL(String(ORIGIN)).origin).toBe(ORIGIN);
  expect(bindingsOf("wrangler.admin.jsonc", env)["SITE"]).toBe(ORIGIN);
});
