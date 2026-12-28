import { describe, expect, test } from "vitest";
import {
  readAnthropicCosts,
  readCloudflareUsage,
  readOpenAiCosts,
  readSpaceXsiUsage,
} from "../../src/domain/bills.ts";
import { ShapeError } from "../../src/domain/shape.ts";
import anthropic from "../fixtures/bills/anthropic.json" with { type: "json" };
import cloudflare from "../fixtures/bills/cloudflare.json" with { type: "json" };
import openai from "../fixtures/bills/openai.json" with { type: "json" };
import spacexsi from "../fixtures/bills/spacexsi.json" with { type: "json" };

/** A sample answer with some of its fields changed. */
const answer = (sample: object, changes: object = {}) => JSON.stringify({ ...sample, ...changes });

/** Cloudflare's sample row, as if it stood for the given service. */
const usage = (changes: object) =>
  answer(cloudflare, { result: [{ ...cloudflare.result[0], ...changes }] });

/** A day of OpenAI's costs with the given amounts. */
const costs = (...amounts: object[]) =>
  answer(openai, {
    data: [{ start_time: 1_797_465_600, results: amounts.map((amount) => ({ amount })) }],
  });

describe("The sample answers of the documentation", () => {
  test("OpenAI bills in dollars, with a bucket for each day", () => {
    const { days, asOf } = readOpenAiCosts(answer(openai));
    expect([...days]).toEqual([["2026-12-17", 54_000_000]]);
    expect(asOf).toBeUndefined();
  });

  test("Anthropic bills in cents, and says how far its amounts reach", () => {
    const { days, asOf } = readAnthropicCosts(answer(anthropic, { has_more: false }));
    expect([...days]).toEqual([["2026-09-01", 412_800_000_000]]);
    expect(asOf).toBe("2026-10-01T04:02:11.000Z");
  });

  test("Anthropic answers with an empty list and no time while it has no data", () => {
    const empty = { has_more: false, data: [], data_refreshed_at: null };
    const { days, asOf } = readAnthropicCosts(answer(anthropic, empty));
    expect([...days]).toEqual([]);
    expect(asOf).toBeUndefined();
  });

  test("SpaceXSI bills in dollars, with a series for each group", () => {
    expect([...readSpaceXsiUsage(answer(spacexsi)).days]).toEqual([
      ["2025-10-01", 759_737_250],
      ["2025-10-02", 103_700],
      ["2025-10-03", 140_000_000],
      ["2025-10-04", 0],
      ["2025-10-05", 0],
      ["2025-10-06", 0],
      ["2025-10-07", 0],
    ]);
  });

  test("Cloudflare bills every service in dollars, and only Workers AI counts", () => {
    expect([...readCloudflareUsage(answer(cloudflare)).days]).toEqual([]);
    for (const name of [{ ServiceName: "Workers AI" }, { ServiceFamilyName: "Workers AI" }]) {
      expect([...readCloudflareUsage(usage(name)).days]).toEqual([["2025-02-01", 750_000_000]]);
    }
  });
});

test("the amounts of a day add up to the billionth of a dollar, credits too", () => {
  const amounts = [0.1, 0.2, 0.000000001, -0.025];
  const { days } = readOpenAiCosts(costs(...amounts.map((value) => ({ value, currency: "usd" }))));
  expect([...days]).toEqual([["2026-12-17", 275_000_001]]);
});

test("a refund brings no day below zero", () => {
  const amounts = [1, -20].map((value) => ({ value, currency: "usd" }));
  expect([...readOpenAiCosts(costs(...amounts)).days]).toEqual([["2026-12-17", 0]]);
});

test("a day without an amount isn't on the bill", () => {
  expect([...readOpenAiCosts(costs()).days]).toEqual([]);
});

describe("A bill is turned down", () => {
  const usd = { value: 1, currency: "usd" };
  test.each([
    ["isn't JSON", readOpenAiCosts, "<html>"],
    ["goes on", readOpenAiCosts, answer(openai, { has_more: true })],
    ["may go on", readOpenAiCosts, answer(openai, { has_more: undefined })],
    ["names no amount", readOpenAiCosts, costs({ currency: "usd" })],
    ["gives its amount as text", readOpenAiCosts, costs({ ...usd, value: "1" })],
    ["is in another currency", readOpenAiCosts, costs({ ...usd, currency: "eur" })],
    ["names more than the board can count", readOpenAiCosts, costs({ ...usd, value: 1e8 })],
    [
      "adds up to more than the board can count",
      readOpenAiCosts,
      costs(...Array.from({ length: 4 }, () => ({ ...usd, value: 5e6 }))),
    ],
    ["has more pages", readAnthropicCosts, answer(anthropic)],
    [
      "has amounts that reach no time",
      readAnthropicCosts,
      answer(anthropic, { has_more: false, data_refreshed_at: null }),
    ],
    ["holds only a part", readSpaceXsiUsage, answer(spacexsi, { limitReached: true })],
    ["reports a failure", readCloudflareUsage, answer(cloudflare, { success: false })],
    [
      "has a service in another currency",
      readCloudflareUsage,
      usage({ ServiceName: "Workers AI", BillingCurrency: "EUR" }),
    ],
  ])("when it %s", (_, read, body) => {
    expect(() => read(body)).toThrow(ShapeError);
  });
});
