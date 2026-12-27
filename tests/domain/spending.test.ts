import { describe, expect, test } from "vitest";
import { costOfNeurons, costOfTokens, TOKEN_PRICES } from "../../src/domain/prices.ts";
import {
  DOLLAR,
  isCurrent,
  limitFrom,
  limitReached,
  mayRun,
  monthOf,
  type Activity,
} from "../../src/domain/spending.ts";

const CENT = DOLLAR / 100;
const call = (changes: Partial<Activity> = {}): Activity => ({
  on: true,
  capped: false,
  highestCost: 1,
  ...changes,
});

describe("A paid call goes out", () => {
  test("only while its switch is on", () => {
    expect(mayRun(call(), { limit: DOLLAR, spent: 0 })).toBe(true);
    expect(mayRun(call({ on: false }), { limit: DOLLAR, spent: 0 })).toBe(false);
    expect(mayRun(call({ on: false, capped: true }), { limit: null, spent: 0 })).toBe(false);
  });

  test("without a limit only where a cap of its own bounds it", () => {
    expect(mayRun(call(), { limit: null, spent: 0 })).toBe(false);
    expect(mayRun(call({ capped: true }), { limit: null, spent: 0 })).toBe(true);
    expect(mayRun(call({ capped: true }), { limit: DOLLAR, spent: DOLLAR })).toBe(false);
  });

  test("only while the limit has room for its highest cost, and for a cent at least", () => {
    const amounts = [0, 1, CENT - 1, CENT, CENT + 1, 2 * CENT, DOLLAR - CENT, DOLLAR];
    for (const limit of amounts) {
      for (const spent of amounts) {
        for (const highestCost of amounts) {
          const fits = spent + Math.max(highestCost, CENT) <= limit;
          expect(mayRun(call({ highestCost }), { limit, spent })).toBe(fits);
        }
      }
    }
  });

  test("only when every figure is known", () => {
    const budget = { limit: DOLLAR, spent: 0 };
    expect(mayRun(call(), budget)).toBe(true);
    expect(mayRun(call({ highestCost: Infinity }), budget)).toBe(false);
    expect(mayRun(call({ highestCost: NaN }), budget)).toBe(false);
    expect(mayRun(call(), { ...budget, spent: NaN })).toBe(false);
    expect(mayRun(call(), { ...budget, limit: NaN })).toBe(false);
  });

  test("only while the cost of the month is known, once there is a limit to keep", () => {
    expect(mayRun(call({ capped: true }), { limit: DOLLAR, spent: null })).toBe(false);
    expect(mayRun(call({ capped: true }), { limit: null, spent: null })).toBe(true);
    expect(mayRun(call(), { limit: null, spent: null })).toBe(false);
  });
});

describe("The monthly limit", () => {
  test("is an amount in dollars, and null while its setting is missing", () => {
    expect(limitFrom(undefined)).toBeNull();
    expect(limitFrom(5)).toBe(5 * DOLLAR);
    expect(limitFrom(0.29)).toBe(29 * CENT);
    expect(limitFrom(0)).toBe(0);
  });

  test.each([null, "5", true, -1, NaN, Infinity])("is zero when its setting is %j", (setting) => {
    expect(limitFrom(setting)).toBe(0);
  });
});

test("a limit is reached once less than a cent of it is left", () => {
  expect(limitReached({ limit: null, spent: 9 * DOLLAR })).toBe(false);
  expect(limitReached({ limit: DOLLAR, spent: null })).toBeNull();
  for (const spent of [0, DOLLAR - CENT, DOLLAR - CENT + 1, DOLLAR]) {
    expect(limitReached({ limit: DOLLAR, spent })).toBe(!mayRun(call(), { limit: DOLLAR, spent }));
  }
  expect(limitReached({ limit: 0, spent: 0 })).toBe(true);
});

test("a bill is current for a day after the time that its amounts reach", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  expect(isCurrent("2026-12-27T12:00:00.000Z", now)).toBe(true);
  expect(isCurrent("2026-12-26T12:00:00.000Z", now)).toBe(true);
  expect(isCurrent("2026-12-26T11:59:59.999Z", now)).toBe(false);
  expect(isCurrent(null, now)).toBe(false);
});

test("a month begins at midnight UTC and sorts before its days", () => {
  expect(monthOf(new Date("2026-12-31T23:59:59.999Z"))).toBe("2026-12");
  expect(monthOf(new Date("2026-12-31T19:00:00-05:00"))).toBe("2027-01");
  expect(["2026-12-01", "2026-12", "2026-11-30"].toSorted()).toEqual([
    "2026-11-30",
    "2026-12",
    "2026-12-01",
  ]);
});

test("1,000 neurons cost 1.1 cents", () => {
  expect(costOfNeurons(1_000)).toBe(11_000_000);
  expect(costOfNeurons(1)).toBe(11_000);
});

describe("The tokens of a model", () => {
  test("cost what its price list says for a million", () => {
    expect(costOfTokens("gpt-6-luna", { in: 1_000_000, out: 0 })).toBe(10 * CENT);
    expect(costOfTokens("gpt-6-luna", { in: 0, out: 1_000_000 })).toBe(50 * CENT);
    expect(costOfTokens("command-r7b-12-2024", { in: 40, out: 10 })).toBe(3_000);
  });

  test("cost Infinity without a price", () => {
    expect(costOfTokens("another-model", { in: 1, out: 1 })).toBe(Infinity);
  });

  test("have prices above zero, from a page that lists them", () => {
    for (const { in: read, out, source } of Object.values(TOKEN_PRICES)) {
      expect(Math.min(read, out)).toBeGreaterThan(0);
      expect(new URL(source.url).protocol).toBe("https:");
    }
  });
});
