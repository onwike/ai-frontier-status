import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import targets from "./config/coverage.json" with { type: "json" };

const all = (percent: number) => ({ lines: percent, functions: percent, statements: percent });

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["tests/**/*.test.ts"],
          exclude: ["tests/{browser,collector,site}/**"],
          testTimeout: 20_000,
        },
      },
      {
        // The tests of the Workers run in Cloudflare's own runtime.
        plugins: [
          cloudflareTest(async () => ({
            miniflare: {
              compatibilityDate: "2026-12-17",
              d1Databases: ["DB"],
              r2Buckets: ["SNAPSHOTS"],
              kvNamespaces: ["PAGES"],
              bindings: { MIGRATIONS: await readD1Migrations("migrations") },
            },
          })),
        ],
        test: { name: "workers", include: ["tests/{collector,site}/**/*.test.ts"] },
      },
      {
        // These open the built site in Chrome.
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.ts"],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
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
