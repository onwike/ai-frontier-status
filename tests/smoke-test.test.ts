import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { smokeTest } from "../tools/smoke-test.ts";

describe("a site that gives no answer", () => {
  /** Takes every request and never answers. */
  const silent = createServer(() => undefined);
  let origin = "";
  beforeEach(async () => {
    await new Promise<void>((ready) => silent.listen(0, "localhost", ready));
    const address = silent.address();
    origin = `http://localhost:${String(typeof address === "object" && address?.port)}`;
  });
  const close = () => {
    silent.close();
    silent.closeAllConnections();
  };
  afterEach(() => {
    vi.restoreAllMocks();
    close();
  });

  /** The first check needs no browser. */
  const reason = async () => (await smokeTest(origin, {} as Browser)).lines.at(-1);

  test("fails with the reason of the network", async () => {
    close();
    expect(await reason()).toContain(`${origin}/robots.txt doesn't answer: `);
    expect(await reason()).toContain("ECONNREFUSED");
  });

  test("fails after half a minute", { timeout: 5000 }, async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    // A second lasts for a millisecond here.
    const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => timeout(ms / 1000));
    expect(await reason()).toMatch(/\/robots\.txt doesn't answer: .+ timeout$/);
    expect(limit).toHaveBeenCalledWith(30_000);
  });
});

test.each(["", "status.example.com", "localhost:8787", "https://"])(
  'the command asks for an address when it gets "%s"',
  (given) => {
    const command = join(import.meta.dirname, "../tools/bin/smoke-test.ts");
    const { status, stderr } = spawnSync(process.execPath, [command, given], { encoding: "utf8" });
    expect(stderr).toContain("Name the address of a site, such as https://status.example.com.");
    expect(status).toBe(1);
  },
);
