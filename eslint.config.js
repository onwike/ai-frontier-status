import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

const SQL = "/\\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|SET|VALUES|ORDER BY|LIMIT)\\b/";

export default defineConfig(
  { ignores: ["node_modules/", "dist/", ".wrangler/", "coverage/"] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Every SQL statement stands whole, and its values go in through bind().
    files: ["src/**/*.ts", "tools/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        "[callee.property.name='prepare'] > .arguments:not(Literal, Identifier, TemplateLiteral[expressions.length=0])",
        `TemplateLiteral[expressions.length>0] > TemplateElement[value.raw=${SQL}]`,
        `BinaryExpression[operator="+"] > Literal[value=${SQL}]`,
        `BinaryExpression[operator="+"] > TemplateLiteral > TemplateElement[value.raw=${SQL}]`,
      ],
    },
  },
  {
    // The tsconfig.json of these folders leaves out the types of the network, storage and timers, and
    // these rules stop direct calls to the clock and to chance.
    files: ["src/domain/**/*.ts", "src/pages/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now" },
        { object: "Math", property: "random" },
      ],
      "no-restricted-syntax": ["error", "[callee.name='Date'][arguments.length=0]"],
    },
  },
  {
    // Only the probes themselves, their schedule, the board, which shows them beside the official
    // states, and the data for the pages may import these.
    files: ["src/**/*.ts"],
    ignores: [
      "src/domain/board.ts",
      "src/collector/probe.ts",
      "src/collector/index.ts",
      "src/collector/publish.ts",
      "src/pages/data.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["**/probes.ts", "**/probe.ts"] }],
    },
  },
);
