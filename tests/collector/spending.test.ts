import { beforeEach, describe, expect, test } from "vitest";
import { setAside, settle } from "../../src/collector/spending.ts";
import { DOLLAR } from "../../src/domain/spending.ts";
import { DB, rows, setting } from "./database.ts";

const NOON = new Date("2026-12-27T12:00:00Z");
const CENT = DOLLAR / 100;
const costs = () => rows("SELECT day, source, nanos, tokens FROM costs ORDER BY day, source");
const reserve = (source: string, cents: number, at = NOON) =>
  setAside(DB, source, { on: true, capped: false, highestCost: cents * CENT }, at);

beforeEach(() => setting("monthly-limit", 1));

describe("money for a paid call", () => {
  test("is set aside at its highest, and what the call cost takes its place", async () => {
    const first = await reserve("acme", 5);
    const second = await reserve("acme", 5);
    if (first === null || second === null) throw new Error("There was room for both.");
    expect(await costs()).toEqual([
      { day: "2026-12-27", source: "acme", nanos: 10 * CENT, tokens: 0 },
    ]);
    await settle(DB, first, { nanos: 2 * CENT, tokens: 30 }).run();
    expect(await costs()).toEqual([
      { day: "2026-12-27", source: "acme", nanos: 7 * CENT, tokens: 30 },
    ]);
    await settle(DB, second, { nanos: 0, tokens: 0 }).run();
    expect(await costs()).toEqual([
      { day: "2026-12-27", source: "acme", nanos: 2 * CENT, tokens: 30 },
    ]);
  });

  test("stays within the limit when many calls start at once", async () => {
    const sources = Array.from({ length: 24 }, (_, index) => `source ${String(index % 5)}`);
    const held = await Promise.all(sources.map((source) => reserve(source, 9)));
    expect(held.filter((money) => money !== null)).toHaveLength(11);
    expect(await rows("SELECT sum(nanos) AS spent FROM costs")).toEqual([{ spent: 99 * CENT }]);
  });

  test("counts for the whole month and no longer", async () => {
    const at = (time: string) => new Date(`2026-${time}Z`);
    expect(await reserve("acme", 90, at("11-30T23:59:59"))).not.toBeNull();
    expect(await reserve("acme", 90, at("12-01T00:00:00"))).not.toBeNull();
    expect(await reserve("other", 11, at("12-31T23:59:59"))).toBeNull();
    expect(await reserve("other", 11, new Date("2027-01-01T00:00:00Z"))).not.toBeNull();
  });

  test("leaves no trace where the call may not go out", async () => {
    expect(await reserve("acme", 50)).not.toBeNull();
    const before = await costs();
    expect(await reserve("acme", 51)).toBeNull();
    await setting("monthly-limit", undefined);
    expect(await reserve("acme", 1)).toBeNull();
    expect(await costs()).toEqual(before);
  });
});
