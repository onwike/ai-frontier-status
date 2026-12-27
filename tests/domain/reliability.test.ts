import { describe, expect, test } from "vitest";
import {
  errorBudget,
  isUpToDate,
  percentOf,
  pollTiming,
  pollWindow,
  TARGET_PERCENT,
} from "../../src/domain/reliability.ts";

const SECOND = 1000;
const EVERY = 5 * 60 * SECOND;
const HOUR = 12 * EVERY;
const DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 27);

/** A poll that was due after so many others, and how long after that it began. */
const poll = (index: number, delay = 2 * SECOND, finished = true) => {
  const scheduledAt = START + index * EVERY;
  const startedAt = scheduledAt + delay;
  return { scheduledAt, startedAt, finishedAt: finished ? startedAt + 1800 : null };
};
const polls = (count: number) => Array.from({ length: count }, (_, index) => poll(index));
const during = (count: number) => ({ from: START, to: START + count * EVERY });

describe("poll timing", () => {
  test("a poll is on time when it starts within 60 seconds of its time and finishes", () => {
    const outcome = (delay: number, finished = true) => {
      const { late, missed } = pollTiming([poll(0, delay, finished)], during(1), EVERY);
      return { late, missed };
    };
    expect(outcome(0)).toEqual({ late: 0, missed: 0 });
    expect(outcome(60 * SECOND)).toEqual({ late: 0, missed: 0 });
    expect(outcome(60 * SECOND + 1)).toEqual({ late: 1, missed: 0 });
    expect(outcome(0, false)).toEqual({ late: 0, missed: 1 });
  });

  test("the schedule says how many polls to expect, so one without a record is missed", () => {
    const ran = polls(24).filter((_, index) => ![3, 4, 17].includes(index));
    expect(pollTiming(ran, during(24), EVERY)).toEqual({
      expected: 24,
      late: 0,
      missed: 3,
      hours: [
        { from: START, late: 0, missed: 2 },
        { from: START + HOUR, late: 0, missed: 1 },
      ],
    });
    expect(pollTiming([], during(12), EVERY)).toMatchObject({ expected: 12, missed: 12 });
  });

  test("an hour counts its late and its missed polls apart", () => {
    const ran = [poll(0, 61 * SECOND), poll(1), poll(2, 90 * SECOND), ...polls(12).slice(4)];
    expect(pollTiming(ran, during(12), EVERY).hours).toEqual([{ from: START, late: 2, missed: 1 }]);
  });

  test("polls outside the window don't count", () => {
    const ran = [poll(-1, HOUR), poll(0), poll(1), poll(2, HOUR)];
    expect(pollTiming(ran, during(2), EVERY)).toEqual({
      expected: 2,
      late: 0,
      missed: 0,
      hours: [],
    });
  });
});

describe("the window", () => {
  const now = START + 40 * DAY + 3 * SECOND;

  test("30 days hold 8,640 polls, and the latest one waits until the next is due", () => {
    const { from, to } = pollWindow(START, now, EVERY);
    expect(to).toBe(START + 40 * DAY);
    expect(from).toBe(START + 10 * DAY + EVERY);
    expect(pollWindow(START, START + 40 * DAY, EVERY).from).toBe(START + 10 * DAY);
    expect(pollTiming([], pollWindow(START, START + 40 * DAY, EVERY), EVERY).expected).toBe(8640);
  });

  test("nothing before the first poll counts", () => {
    const first = START + 39 * DAY;
    expect(pollWindow(first, now, EVERY).from).toBe(first);
    expect(pollTiming([], pollWindow(first, first + SECOND, EVERY), EVERY)).toMatchObject({
      expected: 0,
      missed: 0,
    });
  });
});

describe("the error budget", () => {
  test("its size follows from the target and the number of polls", () => {
    expect(errorBudget(8640, 28)).toEqual({ allowed: 43, used: 28, spent: false });
    expect(errorBudget(199, 0).allowed).toBe(0);
    expect(errorBudget(200, 0).allowed).toBe(1);
  });

  test("it stays unspent while the polls are too few to allow a late one", () => {
    expect(errorBudget(199, 3)).toEqual({ allowed: 0, used: 3, spent: false });
    expect(errorBudget(200, 2)).toEqual({ allowed: 1, used: 2, spent: true });
  });

  test("from then on it's spent exactly when the share of polls on time is under the target", () => {
    for (let expected = 200; expected <= 8640; expected += 37) {
      for (let used = 0; used <= Math.min(expected, 60); used += 1) {
        const share = percentOf(expected - used, expected, 1) ?? 0;
        expect(errorBudget(expected, used).spent).toBe(share < TARGET_PERCENT);
      }
    }
  });
});

test("figures count for two hours", () => {
  const at = (time: number) => new Date(time);
  const computedAt = at(START).toISOString();
  expect(isUpToDate(computedAt, at(START + 2 * HOUR))).toBe(true);
  expect(isUpToDate(computedAt, at(START + 2 * HOUR + 1))).toBe(false);
});

test("a share is rounded down, so only everything reads 100", () => {
  expect(percentOf(8639, 8640, 1)).toBe(99.9);
  expect(percentOf(8640, 8640, 1)).toBe(100);
  expect(percentOf(995, 1000, 1)).toBe(99.5);
  expect(percentOf(2, 3, 2)).toBe(66.66);
  expect(percentOf(0, 0, 1)).toBeNull();
});
