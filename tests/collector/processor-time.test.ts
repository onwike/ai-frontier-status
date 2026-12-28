import { expect, test } from "vitest";
import { measureJobs } from "../../src/collector/processor-time.ts";
import { DB, rows } from "./database.ts";
import { logsWith, WORKERS } from "./logs.ts";

const RUN = new Date("2026-12-27T23:19:00.000Z");
const JOBS: Record<string, string> = { "*/5 * * * *": "poll", "2-59/5 * * * *": "watchdog" };
const saved = () => rows("SELECT * FROM processor_time ORDER BY job");

async function measure(at: Date, ...answer: Record<string, unknown>[]) {
  const { asked, logs } = logsWith(...answer);
  await measureJobs(DB, logs, WORKERS.collector, (cron) => JOBS[cron], at);
  return asked;
}

test("the question is about every scheduled run of the collector, over 24 full hours", async () => {
  expect(await measure(RUN, { cron: "*/5 * * * *", runs: 57, ms: 288 })).toEqual([
    {
      query:
        "SELECT invocationLabel AS cron, COUNT(*) AS runs, " +
        "quantileWeighted(0.99, cpuTimeMs, sampleInterval) AS ms FROM logs.workersLogs " +
        "WHERE timestamp >= $from AND timestamp < $to AND scriptName = $collector " +
        "AND logType = 'cf-worker-event' AND invocationType = 'scheduled' GROUP BY cron",
      params: {
        from: "2026-12-26T23:00:00.000Z",
        to: "2026-12-27T23:00:00.000Z",
        collector: WORKERS.collector,
      },
    },
  ]);
});

test("each measurement stands in the place of the last one, with the jobs of today's schedule", async () => {
  await measure(
    RUN,
    { cron: "*/5 * * * *", runs: 57, ms: 288 },
    { cron: "2-59/5 * * * *", runs: 57, ms: 33 },
    { cron: "*/10 * * * *", runs: 40, ms: 120 },
  );
  const at = { measured_at: "2026-12-27T23:19:00.000Z" };
  expect(await saved()).toEqual([
    { job: "poll", runs: 57, ms: 288, ...at },
    { job: "watchdog", runs: 57, ms: 33, ...at },
  ]);
  await measure(new Date("2026-12-28T00:19:00.000Z"), { cron: "*/5 * * * *", runs: 69, ms: 325 });
  expect(await saved()).toEqual([
    { job: "poll", runs: 69, ms: 325, measured_at: "2026-12-28T00:19:00.000Z" },
  ]);
});

test("an answer that can't be read fails the run and leaves the last measurement", async () => {
  await measure(RUN, { cron: "*/5 * * * *", runs: 57, ms: 288 });
  await expect(measure(RUN, { cron: "*/5 * * * *", runs: 57, ms: null })).rejects.toThrow(
    "data[0].ms isn't a number.",
  );
  expect(await saved()).toMatchObject([{ job: "poll", ms: 288 }]);
});

test.each([
  ["no run", []],
  ["runs of other schedules alone", [{ cron: "*/10 * * * *", runs: 40, ms: 120 }]],
])("an answer with %s fails the run and leaves the last measurement", async (_, answer) => {
  await measure(RUN, { cron: "*/5 * * * *", runs: 57, ms: 288 });
  await expect(measure(RUN, ...answer)).rejects.toThrow("The logs hold no run of a job.");
  expect(await saved()).toMatchObject([{ job: "poll", ms: 288 }]);
});
