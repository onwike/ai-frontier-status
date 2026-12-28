import { expect, test } from "vitest";
import { alarmsOf } from "../../src/pages/alarms.ts";
import type { Reliability } from "../../src/pages/engineering-data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { records } from "./records.ts";
import { at, READER } from "./sample.ts";

type Alarm = Reliability["alarms"][number];

const alarm = (subject: string, given: Partial<Alarm> = {}): Alarm => ({
  kind: "stale source",
  subject,
  raisedAt: at(9, 31).toISOString(),
  clearedAt: null,
  ...given,
});
const shown = (...alarms: Alarm[]) => alarmsOf(alarms, SEED_CATALOG, READER);

test("each alarm has the site's name for its subject, and says when it was raised and cleared", () => {
  const source = "/engineering/reliability.json";
  expect(alarmsOf(records().reliability.alarms, SEED_CATALOG, READER)).toEqual([
    {
      kind: "Stale source",
      subject: "Google Cloud",
      raised: { text: "Dec 17, 12:52 PM", source },
      cleared: "Not yet",
    },
    {
      kind: "Overdue job",
      subject: "Summarizer",
      raised: { text: "Dec 4, 4:17 AM", source },
      cleared: "Dec 4, 4:27 AM",
    },
  ]);
});

test("alarms that read the same stand there once", () => {
  const { "aws-us-east-1": east, "aws-us-west-2": west } = SEED_CATALOG.pages;
  const [one = "", other = ""] = [east, west].map((page) => page?.feeds[0]?.url);
  expect(one).not.toBe(other);
  expect(shown(alarm(one), alarm(other))).toHaveLength(1);
  const clearedAt = at(9, 41).toISOString();
  expect(shown(alarm(one), alarm(other, { clearedAt }))).toHaveLength(2);
});
