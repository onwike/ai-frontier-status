import { defineConfig } from "vitest/config";
import targets from "./config/coverage.json" with { type: "json" };

const all = (percent: number) => ({ lines: percent, functions: percent, statements: percent });

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts", "tools/**/*.ts"],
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
