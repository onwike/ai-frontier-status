import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";

const FILES = readdirSync(".").filter((name) => /^wrangler\.\w+\.jsonc$/.test(name));

const read = (config: string, env?: string) =>
  readConfig({ config, ...(env !== undefined && { env }) });

/** Each binding of a Worker with the name or the id of what it leads to. */
function bindingsOf(config: string, env?: string): Record<string, unknown> {
  const { d1_databases, r2_buckets, kv_namespaces, services, vars, ...others } = read(config, env);
  const { analytics, version_metadata } = others;
  return Object.fromEntries([
    ...d1_databases.map(({ binding, database_name }) => [binding, database_name]),
    ...r2_buckets.map(({ binding, bucket_name }) => [binding, bucket_name]),
    ...kv_namespaces.map(({ binding, id }) => [binding, id]),
    ...(services ?? []).map(({ binding, service }) => [binding, service]),
    ...[analytics, version_metadata].flatMap((one) =>
      one === undefined ? [] : [[one.binding, null]],
    ),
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

test.each([undefined, "preview"])(
  "the collector knows the Workers of its environment: %s",
  (env) => {
    const nameOf = (worker: string) => read(`wrangler.${worker}.jsonc`, env).name;
    expect(bindingsOf("wrangler.collector.jsonc", env)["WORKERS"]).toEqual({
      site: nameOf("site"),
      admin: nameOf("admin"),
      collector: nameOf("collector"),
      contact: bindingsOf("wrangler.site.jsonc", env)["CONTACT"],
    });
  },
);

test("the names of the board's Workers begin alike, and those of preview end alike", () => {
  for (const file of FILES) {
    expect(read(file).name).toMatch(/^ai-frontier-status(?!.*-preview$)/);
    expect(read(file, "preview").name).toMatch(/^ai-frontier-status.*-preview$/);
  }
});

test.each([undefined, "preview"])("the collector has the logs that its jobs read: %s", (env) => {
  expect(read("wrangler.collector.jsonc", env).observability).toEqual({ enabled: true });
});

/** Everything that the bindings of an environment's Workers lead to, by the name of the binding. */
const targetsIn = (env?: string) =>
  Map.groupBy(
    FILES.flatMap((file) => Object.entries(bindingsOf(file, env))),
    ([binding]) => binding,
  );

test.each([undefined, "preview"])(
  "the Workers of one environment use the same storage: %s",
  (env) => {
    for (const [binding, [first, ...others]] of targetsIn(env)) {
      for (const other of others) expect([binding, other[1]]).toEqual([binding, first?.[1]]);
    }
  },
);

test("every binding of preview leads somewhere", () => {
  const missing = [...targetsIn("preview")].filter(([, targets]) =>
    targets.some(([, target]) => target === undefined),
  );
  expect(missing).toEqual([]);
});

test.each([undefined, "preview"])("the site has the snapshots of the collector: %s", (env) => {
  const snapshots = (worker: string) => bindingsOf(`wrangler.${worker}.jsonc`, env)["SNAPSHOTS"];
  expect(snapshots("site")).toMatch(/snapshots/);
  expect(snapshots("site")).toBe(snapshots("collector"));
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
