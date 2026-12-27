import { writeFile } from "node:fs/promises";
import type { Reporter, TestModule } from "vitest/node";
import { countTests } from "../build-report.ts";

/** Puts the counts of a run beside the summary of its coverage. */
export default class implements Reporter {
  async onTestRunEnd(modules: readonly TestModule[]): Promise<void> {
    await writeFile("coverage/tests.json", JSON.stringify(countTests(modules)));
  }
}
