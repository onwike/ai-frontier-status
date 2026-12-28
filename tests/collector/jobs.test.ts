import { expect, test } from "vitest";
import { finishJob, overdueJobs } from "../../src/collector/jobs.ts";
import { DB, rows } from "./database.ts";

const START = Date.UTC(2026, 11, 27, 7);
const after = (minutes: number) => new Date(START + minutes * 60_000);

test("a job that hasn't run yet has its whole time from the first look", async () => {
  expect(await overdueJobs(DB, after(0))).toEqual([]);
  expect(await overdueJobs(DB, after(15))).toEqual([]);
  expect(await overdueJobs(DB, after(16))).toEqual(["poll", "probes", "summaries"]);
  expect(await overdueJobs(DB, after(3 * 60))).not.toContain("processor-time");
  expect(await overdueJobs(DB, after(3 * 60 + 1))).toContain("processor-time");
  expect(await overdueJobs(DB, after(25 * 60))).not.toContain("clean-up");
  expect(await overdueJobs(DB, after(25 * 60 + 1))).toContain("clean-up");
  expect(await overdueJobs(DB, after(25 * 60))).not.toContain("log-scan");
  expect(await overdueJobs(DB, after(25 * 60 + 1))).toContain("log-scan");
});

test("a finished run starts the time again", async () => {
  await overdueJobs(DB, after(0));
  await finishJob(DB, "probes", after(11));
  expect(await overdueJobs(DB, after(26))).toEqual(["poll", "summaries"]);
  expect(await overdueJobs(DB, after(27))).toEqual(["poll", "probes", "summaries"]);
  expect(await rows("SELECT * FROM jobs WHERE name = 'probes'")).toEqual([
    {
      name: "probes",
      watched_from: after(0).toISOString(),
      finished_at: after(11).toISOString(),
    },
  ]);
});
