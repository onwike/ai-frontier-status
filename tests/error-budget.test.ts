import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Reliability } from "../src/pages/engineering-data.ts";
import { reasonToWait } from "../tools/error-budget.ts";
import { records } from "./pages/records.ts";

const NOW = new Date();
const { reliability } = records();
const withBudget = (used: number, spent: boolean): Reliability => ({
  ...reliability,
  computedAt: NOW.toISOString(),
  errorBudget: { ...reliability.errorBudget, used, spent },
});
const WITHIN = withBudget(43, false);
const SPENT = withBudget(44, true);
const REASON =
  'The error budget is spent: 44 late or missed polls of 43 allowed. Until it recovers, a pull request needs the label "reliability".';

describe("a pull request", () => {
  const reasonWith = (labels: readonly string[], record: unknown) =>
    reasonToWait(labels, () => Promise.resolve(record), NOW);

  test("goes in as long as the error budget lasts", async () => {
    expect(await reasonWith([], WITHIN)).toBeNull();
  });

  test("waits while the budget is spent, unless it works on reliability", async () => {
    expect(await reasonWith([], SPENT)).toBe(REASON);
    expect(await reasonWith(["design", "reliability of tests"], SPENT)).toBe(REASON);
    expect(await reasonWith(["design", "reliability"], SPENT)).toBeNull();
  });

  test.each([
    ["10 days old", { ...WITHIN, computedAt: "2026-12-07T18:00:02.000Z" }],
    ["without a time", { errorBudget: WITHIN.errorBudget }],
    ["without a budget", { computedAt: WITHIN.computedAt }],
    ["silent on whether it's spent", { ...WITHIN, errorBudget: { allowed: 43, used: 900 } }],
    ["empty", null],
  ])("waits while the figures are %s", async (_, record) => {
    expect(await reasonWith(["design"], record)).toBe(
      'The live site has no current figures on its error budget. Until it has, a pull request needs the label "reliability".',
    );
  });

  test("that works on reliability goes in even when the site doesn't answer", async () => {
    const read = () => Promise.reject(new Error("No answer."));
    expect(await reasonToWait(["reliability"], read, NOW)).toBeNull();
    await expect(reasonToWait([], read, NOW)).rejects.toThrow("No answer.");
  });
});

describe("the command", () => {
  let folder = "";
  let answer: Reliability | null = null;
  const site = createServer(({ url }, response) => {
    const known = url === "/engineering/reliability.json" && answer !== null;
    response.writeHead(known ? 200 : 404).end(JSON.stringify(answer));
  });
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "budget-"));
    await new Promise<void>((ready) => site.listen(0, "localhost", ready));
  });
  afterAll(async () => {
    site.close();
    await rm(folder, { recursive: true, force: true });
  });

  /** Runs the command as the workflow does, for a pull request with these labels. */
  const run = async (...labels: string[]) => {
    const event = join(folder, "event.json");
    const pull = { labels: labels.map((name) => ({ name })) };
    await writeFile(event, JSON.stringify({ pull_request: pull }));
    const origin = `http://localhost:${String((site.address() as AddressInfo).port)}`;
    return new Promise<{ passed: boolean; said: string }>((done) => {
      execFile(
        process.execPath,
        ["tools/bin/error-budget.ts", "--pull-request", event],
        { env: { ...process.env, SITE_ORIGIN: origin } },
        (error, said, trouble) => {
          done({ passed: error === null, said: `${said}${trouble}` });
        },
      );
    });
  };

  test("fails a feature while the live site's budget is spent, and passes work on reliability", async () => {
    answer = SPENT;
    expect(await run("feature")).toEqual({ passed: false, said: `${REASON}\n` });
    expect(await run("reliability")).toEqual({ passed: true, said: "" });
    answer = WITHIN;
    expect(await run("feature")).toEqual({ passed: true, said: "" });
  });

  test("fails when the site has no figures", async () => {
    answer = null;
    const { passed, said } = await run();
    expect(passed).toBe(false);
    expect(said).toContain("/engineering/reliability.json answers 404.");
  });
});
