import { beforeEach, describe, expect, test } from "vitest";
import { MONTHLY_GUARD, takeSlot } from "../../src/collector/sends.ts";
import { DAILY_BUDGET, type SendClass } from "../../src/domain/sends.ts";
import { DB, rows } from "./database.ts";

const DAY = new Date("2026-12-27T23:59:59Z");
const NEXT_DAY = new Date("2026-12-28T00:00:00Z");
const NEXT_MONTH = new Date("2027-01-01T00:00:00Z");
const spend = (day: string, kind: string, count: number) =>
  DB.prepare("INSERT INTO sends (day, class, count) VALUES (?, ?, ?)").bind(day, kind, count).run();
/** Asks for slots all at once, and counts those that it got. */
async function ask(kind: SendClass, times: number): Promise<number> {
  const asked = Array.from({ length: times }, () => takeSlot(DB, kind, DAY));
  return (await Promise.all(asked)).filter(Boolean).length;
}

test("each class has a budget for a day, and the emails of a month stay under 3,000", () => {
  expect(DAILY_BUDGET).toEqual({ alarm: 1, catalog: 3, "log scan": 1, "test alarm": 3 });
  expect(MONTHLY_GUARD).toBe(2_900);
});

test.each(Object.entries(DAILY_BUDGET) as [SendClass, number][])(
  "%s gets %i slots a day, even when all are asked for at once",
  async (kind, budget) => {
    await spend("2026-12-27", "contact", 9);
    expect(await ask(kind, budget + 3)).toBe(budget);
    expect(await takeSlot(DB, kind, NEXT_DAY)).toBe(true);
  },
);

describe("with a budget for contact emails in the database", () => {
  beforeEach(async () => {
    const write = DB.prepare(
      `INSERT INTO email_budgets (class, daily) VALUES (?, ?)
       ON CONFLICT (class) DO UPDATE SET daily = excluded.daily`,
    );
    await DB.batch([write.bind("another", 4), write.bind("contact", 8), write.bind("contact", 9)]);
  });

  test("a test alarm keeps to it, together with the contact emails", async () => {
    await spend("2026-12-27", "contact", 4);
    await spend("2026-12-27", "catalog", 3);
    expect(await ask("test alarm", 12)).toBe(5);
    expect(await rows("SELECT class, count FROM sends WHERE class <> 'catalog'")).toEqual([
      { class: "contact", count: 4 },
      { class: "test alarm", count: 5 },
    ]);
    expect(await takeSlot(DB, "test alarm", NEXT_DAY)).toBe(true);
  });

  test("the other classes keep to their own", async () => {
    await spend("2026-12-27", "contact", 9);
    expect(await ask("catalog", 12)).toBe(DAILY_BUDGET.catalog);
    expect(await ask("test alarm", 1)).toBe(0);
  });
});

test("near the month's limit only an alarm still goes out", async () => {
  await spend("2026-12-01", "contact", MONTHLY_GUARD - 1);
  expect(await takeSlot(DB, "catalog", DAY)).toBe(true);
  expect(await takeSlot(DB, "catalog", DAY)).toBe(false);
  expect(await takeSlot(DB, "log scan", DAY)).toBe(false);
  expect(await takeSlot(DB, "test alarm", DAY)).toBe(false);
  expect(await takeSlot(DB, "alarm", DAY)).toBe(true);
  expect(await takeSlot(DB, "catalog", NEXT_MONTH)).toBe(true);
});
