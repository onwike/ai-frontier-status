import { describe, expect, test } from "vitest";
import { inWords, providerPosture, providerStates } from "../../src/domain/posture.ts";
import type { State } from "../../src/domain/state.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

describe("the state of a provider", () => {
  const allUp = new Map<string, State>(
    SEED_CATALOG.providers.flatMap(({ id, products }) =>
      products.map((product) => [`${id}/${product.id}`, "Operational"] as const),
    ),
  );
  test.each<[State, State, State]>([
    ["Operational", "Degraded", "Degraded"],
    ["Degraded", "Down", "Down"],
    ["Operational", "Unknown", "Unknown"],
    ["Unknown", "Degraded", "Degraded"],
    ["Operational", "Not listed", "Operational"],
    ["Unknown", "Not listed", "Unknown"],
    ["Not listed", "Not listed", "Not listed"],
  ])("a provider with products %s and %s is %s", (api, app, expected) => {
    const states = new Map([...allUp, ["deepseek/api", api], ["deepseek/chat", app]] as const);
    expect(providerStates(SEED_CATALOG, states).get("deepseek")).toBe(expected);
  });

  test("a product whose status page has no feed doesn't count for its provider", () => {
    const states = new Map([...allUp, ["google/gemini-api", "Unknown"]] as const);
    expect(providerStates(SEED_CATALOG, states).get("google")).toBe("Operational");
  });
});

describe("the components of a provider", () => {
  const componentsIn = (id: string, polls = pollsWith(), now = NOW) => {
    const provider = SEED_CATALOG.providers.find((candidate) => candidate.id === id);
    if (!provider) throw new Error(`The catalog has no ${id}.`);
    return providerPosture(SEED_CATALOG, provider, polls, now).items;
  };

  test("are those that its status page lists", () => {
    const polls = pollsWith({
      [FEED.claude]: withComponents("statuspage/claude-open-incident.json", {
        rwppv331jlwc: "partial_outage",
        yyzkbfz2thpt: null,
      }),
    });
    expect(componentsIn("anthropic", polls)).toEqual([
      { name: "Claude API (api.anthropic.com)", state: "Operational" },
      { name: "Claude Console (platform.claude.com)", state: "Operational" },
      { name: "claude.ai", state: "Degraded" },
    ]);
  });

  test("count once where several products share one", () => {
    const names = componentsIn("cohere").map(({ name }) => name);
    expect(names).toHaveLength(22);
    expect(names.filter((name) => name === "All Endpoints")).toHaveLength(1);
  });

  test("both count when two have the same name", () => {
    const names = componentsIn("openai").map(({ name }) => name);
    expect(names).toHaveLength(29);
    expect(names.filter((name) => name === "Login")).toHaveLength(2);
  });

  test("are unknown without a fresh reading", () => {
    const later = new Date(NOW.getTime() + 16 * 60_000);
    const states = componentsIn("deepseek", pollsWith(), later).map(({ state }) => state);
    expect(new Set(states)).toEqual(new Set(["Unknown"]));
  });
});

test.each([
  [1, "one"],
  [9, "nine"],
  [10, "10"],
  [12, "12"],
  [1234, "1,234"],
])("%s is written %s", (count, text) => {
  expect(inWords(count)).toBe(text);
});
