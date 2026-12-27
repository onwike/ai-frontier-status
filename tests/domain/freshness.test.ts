import { expect, test } from "vitest";
import { freshTime } from "../../src/domain/freshness.ts";

const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 27, 0, minute));
const MINUTE = 60_000;

test("sources are fresh together until the oldest reading is 15 minutes old", () => {
  expect(freshTime([at(0), at(0)], at(0), at(5))).toBe(5 * MINUTE);
  expect(freshTime([at(0), at(-12)], at(0), at(5))).toBe(3 * MINUTE);
  expect(freshTime([at(0), at(-15)], at(0), at(5))).toBe(0);
  expect(freshTime([at(0), at(-40)], at(0), at(5))).toBe(0);
});

test("after a gap the first 15 minutes of it were fresh", () => {
  expect(freshTime([at(0)], at(0), at(60))).toBe(15 * MINUTE);
});

test("a source without a reading is never fresh", () => {
  expect(freshTime([at(0), undefined], at(0), at(5))).toBe(0);
});
