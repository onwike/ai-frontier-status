import { describe, expect, test } from "vitest";
import budgets from "../config/budgets.json" with { type: "json" };
import { LOOKS } from "../src/looks/looks.ts";
import { misses, overweight, scoresOf, type Report } from "../tools/budgets.ts";

const report = (scores: Record<string, number | null>, kilobytes: number): Report => ({
  categories: Object.fromEntries(
    Object.entries({
      performance: 1,
      accessibility: 1,
      "best-practices": 1,
      seo: 1,
      ...scores,
    }).map(([name, score]) => [name, { score }]),
  ),
  audits: { "total-byte-weight": { numericValue: kilobytes * 1024 } },
});

test("every look has a weight that its pages have to stay within", () => {
  expect(Object.keys(budgets.kilobytes)).toEqual(Object.keys(LOOKS));
});

test("a page may weigh as many whole kilobytes as its look allows", () => {
  expect(overweight(100 * 1024, "chart")).toEqual([]);
  expect(overweight(100 * 1024 + 1, "chart")).toEqual([
    "the page weighs 101 KB and may weigh 100 KB",
  ]);
  expect(overweight(100 * 1024 + 1, "orbit")).toEqual([]);
});

describe("A page", () => {
  test("within the budgets misses nothing", () => {
    expect(misses(report({ performance: 0.95 }, 100), "chart")).toEqual([]);
  });

  test("misses each score that is too low, or that nobody could measure", () => {
    expect(
      misses(report({ performance: 0.94, accessibility: 0.99, seo: null }, 80), "chart"),
    ).toEqual([
      "performance is 94 and has to be 95",
      "accessibility is 99 and has to be 100",
      "seo is 0 and has to be 100",
    ]);
  });

  test("misses the weight of its own look", () => {
    expect(misses(report({}, 100.1), "chart")).toEqual([
      "the page weighs 101 KB and may weigh 100 KB",
    ]);
    expect(misses(report({}, 100.1), "orbit")).toEqual([]);
    expect(misses(report({}, 0), "unknown")).toEqual([]);
  });

  test("misses everything when its report is empty", () => {
    expect(misses({ categories: {}, audits: {} }, "chart")).toHaveLength(5);
  });
});

test("the scores of a page are whole numbers out of 100, and 0 where nobody could measure", () => {
  expect(scoresOf(report({ performance: 0.978, seo: null }, 80))).toEqual({
    performance: 98,
    accessibility: 100,
    "best-practices": 100,
    seo: 0,
  });
});
