import { afterEach, describe, expect, test, vi } from "vitest";
import { readFindings, readProcessorTimes } from "../../src/domain/logs.ts";
import { ShapeError } from "../../src/domain/shape.ts";

/** A row as the logs give it, with some of its fields changed. */
const row = (changes: object = {}) => ({
  worker: "ai-frontier-status",
  level: "warn",
  words: "There is no page data yet.",
  count: 3,
  firstAt: "2026-12-26 18:04:46.792",
  lastAt: "2026-12-27 10:35:09.587",
  ...changes,
});
const read = (...words: string[]) => readFindings(words.map((text) => row({ words: text })));
const messageOf = (words: string) => read(words)[0]?.message;

describe("a row of the logs", () => {
  afterEach(() => vi.unstubAllEnvs());

  test("is a finding, and its times are UTC wherever the code runs", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(new Date(0).getTimezoneOffset()).toBe(-540);
    expect(readFindings([row()])).toEqual([
      {
        worker: "ai-frontier-status",
        level: "warning",
        pattern: "There is no page data yet.",
        message: "There is no page data yet.",
        firstAt: "2026-12-26T18:04:46.792Z",
        lastAt: "2026-12-27T10:35:09.587Z",
        count: 3,
      },
    ]);
  });

  test("gives its message on one line, without the stack behind it", () => {
    const stack =
      "    at async askContact (file:///bundle/index.js:3549:20)\n    at async Object.fetch (file:///bundle/index.js:5197:31)";
    expect(messageOf(`The contact Worker has no answer. ${stack}`)).toBe(
      "The contact Worker has no answer.",
    );
    expect(messageOf(`TypeError: no answer\n${stack}`)).toBe("TypeError: no answer");
    expect(messageOf(" The answer\r\n\tcame\u0085at 10 ")).toBe("The answer came at 10");
    // A stack alone still says where the error comes from.
    expect(messageOf(stack)).toBe("at async askContact (file:///bundle/index.js:3549:20)");
    expect(messageOf("")).toBe("");
  });

  test("gives no more than 300 characters of its message", () => {
    expect(messageOf("ä".repeat(300))).toBe("ä".repeat(300));
    expect(messageOf("ä".repeat(301))).toBe(`${"ä".repeat(299)}…`);
    expect(messageOf("😀".repeat(400))).toBe(`${"😀".repeat(299)}…`);
  });
});

describe("the same finding", () => {
  const VARYING = {
    numbers: ["7", "503", "1.5", "1,234", "3549:20", "192.0.2.1", "-5", "+0.5"],
    times: ["2026-12-27T10:35:09.587Z", "2027-01-01T00:00:00Z"],
    dates: ["Sat, 26 Dec 2026 10:35:09 GMT", "Fri, 1 Jan 2027 00:00:00 GMT"],
    hours: ["Dec 31, 11:59 PM", "May 1, 1:05 AM"],
    ids: [
      "0123456789abcdef01234567",
      "abcdefghijklmnop01234567",
      "9b1c2d3e4f5a6b7c",
      "01ABCDEFGHJKMNPQRSTVWXYZ01",
      "req_0123abcdABCD4567efghEFGH",
      "3f0c1f9e-8a7b-4c6d-9e2f-0a1b2c3d4e5f",
      "ABCDEFAB-CDEF-4BCD-ABCD-ABCDEFABCDEF",
      "9b1c2d3e4f5a6b7c-IAD",
      "V1StGXR8_Z5jdHi6B-myT",
    ],
  };

  test.each(Object.entries(VARYING))("is one whose %s differ", (_, values) => {
    for (const place of ["", "reference = ", "(", "/"]) {
      const texts = values.map((value) => `The store is away: ${place}${value}, twice`);
      const found = read(...texts);
      expect(found.map(({ pattern }) => pattern)).toHaveLength(1);
      expect(found[0]?.count).toBe(3 * values.length);
    }
  });

  test.each([
    ["D1 is away.", "R2 is away."],
    ["gpt-6-luna has no answer.", "gpt-6-nova has no answer."],
    ["The server sun is away.", "The server mar is away."],
    ["eu_west_region1 is away.", "us_east_region1 is away."],
    ["The bills can't be read.", "The logs can't be read."],
    ["OPENAI_PROJECT_ID is missing.", "ANTHROPIC_WORKSPACE_ID is missing."],
  ])("is none whose words differ: %s %s", (one, other) => {
    expect(read(one, other)).toHaveLength(2);
  });

  test("is one of one Worker and one level", () => {
    const rows = [row(), row({ worker: "ai-frontier-status-admin" }), row({ level: "error" })];
    expect(readFindings(rows).map(({ worker, level }) => [worker, level])).toEqual([
      ["ai-frontier-status", "warning"],
      ["ai-frontier-status-admin", "warning"],
      ["ai-frontier-status", "error"],
    ]);
  });

  test("has its first and its last time, every entry and the latest message", () => {
    const rows = [
      row({ words: "HTTP 500", lastAt: "2026-12-27 09:00:00.000" }),
      row({ words: "HTTP 404", firstAt: "2026-12-26 12:00:00.000", count: 1 }),
      row({
        words: "HTTP 403",
        firstAt: "2026-12-27 08:00:00.000",
        lastAt: "2026-12-27 08:00:00.000",
      }),
    ];
    for (const order of [rows, rows.toReversed()]) {
      expect(readFindings(order)).toMatchObject([
        {
          message: "HTTP 404",
          firstAt: "2026-12-26T12:00:00.000Z",
          lastAt: "2026-12-27T10:35:09.587Z",
          count: 7,
        },
      ]);
    }
  });
});

test.each([
  ["no list", { rows: [] }],
  ["a row without a Worker", [row({ worker: undefined })]],
  ["a level of another kind", [row({ level: "info" })]],
  ["no words", [row({ words: null })]],
  ["no time", [row({ lastAt: "yesterday" })]],
  ["half an entry", [row({ count: 0.5 })]],
  ["fewer than none", [row({ count: -1 })]],
  ["more than the storage holds", [row({ count: 1e300 })]],
])("an answer with %s is turned down", (_, rows) => {
  expect(() => readFindings(rows)).toThrow(ShapeError);
});

describe("the processor time of the runs", () => {
  const runs = (changes: object = {}) => ({ cron: "*/5 * * * *", runs: 57, ms: 288, ...changes });

  test("has a row for each schedule", () => {
    const rows = [runs(), runs({ cron: "4 * * * *", runs: 5, ms: 0 })];
    expect(readProcessorTimes(rows)).toEqual(rows);
  });

  test.each([
    ["no list", { rows: [] }],
    ["a row without a schedule", [runs({ cron: "" })]],
    ["part of a run", [runs({ runs: 5.5 })]],
    ["no time", [runs({ ms: null })]],
    ["a time below zero", [runs({ ms: -1 })]],
  ])("is turned down with %s", (_, rows) => {
    expect(() => readProcessorTimes(rows)).toThrow(ShapeError);
  });
});
