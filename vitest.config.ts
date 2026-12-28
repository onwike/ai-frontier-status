import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import targets from "./config/coverage.json" with { type: "json" };
import { LOOKS } from "./src/looks/looks.ts";

const all = (percent: number) => ({ lines: percent, functions: percent, statements: percent });
const looks = Object.keys(LOOKS);

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["tests/**/*.test.ts"],
          exclude: ["tests/{admin,browser,collector,site}/**"],
          testTimeout: 60_000,
        },
      },
      {
        // The tests of the Workers run in Cloudflare's own runtime.
        plugins: [
          cloudflareTest(async () => ({
            miniflare: {
              compatibilityDate: "2026-12-17",
              d1Databases: ["DB", "SUBMISSIONS"],
              r2Buckets: ["SNAPSHOTS"],
              kvNamespaces: ["PAGES"],
              bindings: { MIGRATIONS: await readD1Migrations("migrations") },
            },
          })),
        ],
        test: {
          name: "workers",
          include: ["tests/{admin,collector,site}/**/*.test.ts"],
          testTimeout: 60_000,
        },
      },
      // These open the built site in Chrome, once in each look.
      ...looks.map((look) => ({
        test: {
          name: `browser ${look}`,
          include: ["tests/browser/**/*.test.ts"],
          // A look's own parts have a file under its name.
          exclude: looks.flatMap((other) =>
            other === look ? [] : `tests/browser/${other}*.test.ts`,
          ),
          provide: { look },
          testTimeout: 60_000,
          hookTimeout: 60_000,
          expect: { poll: { timeout: 10_000 } },
        },
      })),
    ],
    coverage: {
      provider: "istanbul",
      include: ["src/**/*.ts", "tools/**/*.ts"],
      // The files in tools/bin are short commands around the code in tools/, which the tests cover.
      // The tests in Chrome cover the page's script, where the coverage doesn't reach.
      exclude: ["tools/bin/**", "src/site/browser/**"],
      reporter: ["text", "json-summary"],
      thresholds: {
        ...all(targets.overall),
        ...Object.fromEntries(
          targets.trustCriticalPaths.map((path) => [path, all(targets.trustCritical)]),
        ),
      },
    },
  },
});
