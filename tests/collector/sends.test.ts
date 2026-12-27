import { expect, test } from "vitest";
import {
  DAILY_BUDGET,
  MONTHLY_GUARD,
  takeSlot,
  type SendClass,
} from "../../src/collector/sends.ts";
import { DB } from "./database.ts";

const DAY = new Date("2026-12-27T23:59:59Z");
const NEXT_DAY = new Date("2026-12-28T00:00:00Z");
const NEXT_MONTH = new Date("2027-01-01T00:00:00Z");
const spend = (day: string, kind: SendClass, count: number) =>
  DB.prepare("INSERT INTO sends (day, class, count) VALUES (?, ?, ?)").bind(day, kind, count).run();

test("the budgets of a day come to 100 emails, and those of a month stay under 3,000", () => {
  expect(DAILY_BUDGET).toEqual({
    alarm: 1,
    catalog: 3,
    "log scan": 1,
    "held contact": 1,
    contact: 94,
  });
  expect(MONTHLY_GUARD).toBe(2_900);
});

test.each(Object.entries(DAILY_BUDGET) as [SendClass, number][])(
  "%s gets %i slots a day, even when all are asked for at once",
  async (kind, budget) => {
    const asked = Array.from({ length: budget + 3 }, () => takeSlot(DB, kind, DAY));
    expect((await Promise.all(asked)).filter(Boolean)).toHaveLength(budget);
    expect(await takeSlot(DB, kind, NEXT_DAY)).toBe(true);
  },
);

test("near the month's limit only an alarm still goes out", async () => {
  await spend("2026-12-01", "contact", MONTHLY_GUARD - 1);
  expect(await takeSlot(DB, "contact", DAY)).toBe(true);
  expect(await takeSlot(DB, "contact", DAY)).toBe(false);
  expect(await takeSlot(DB, "catalog", DAY)).toBe(false);
  expect(await takeSlot(DB, "alarm", DAY)).toBe(true);
  expect(await takeSlot(DB, "contact", NEXT_MONTH)).toBe(true);
});
