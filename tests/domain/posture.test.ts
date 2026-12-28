import { describe, expect, test } from "vitest";
import { boardPosture, inWords, providerPosture } from "../../src/domain/posture.ts";
import type { State } from "../../src/domain/state.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

describe("the posture", () => {
  const allUp = new Map<string, State>(
    SEED_CATALOG.providers.flatMap(({ id, products }) =>
      products.map((product) => [`${id}/${product.id}`, "Operational"] as const),
    ),
  );
  const stateOf = (name: string, states: ReadonlyMap<string, State>) =>
    boardPosture(SEED_CATALOG, states).items.find((item) => item.name === name)?.state;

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
    expect(stateOf("DeepSeek", states)).toBe(expected);
  });

  test("a product whose status page has no feed doesn't count for its provider", () => {
    const states = new Map([...allUp, ["google/gemini-api", "Unknown"]] as const);
    const google = boardPosture(SEED_CATALOG, states).items[2];
    expect(google?.state).toBe("Operational");
  });

  test("holds the platforms in trouble, apart from the one that the headline names", () => {
    const states = new Map<string, State>([
      ...allUp,
      ["cloudflare", "Down"],
      ["cloudflare/network", "Down"],
      ["aws", "Unknown"],
      ["oracle-cloud", "Degraded"],
    ]);
    const oracle = { name: "Oracle Cloud", state: "Degraded" };
    expect(boardPosture(SEED_CATALOG, states).platforms).toEqual([
      { name: "Cloudflare", state: "Down" },
      oracle,
    ]);
    for (const state of ["Degraded", "Down"] as const) {
      states.set("openai/chatgpt", state);
      expect(boardPosture(SEED_CATALOG, states).platforms).toEqual([oracle]);
    }
  });

  const postureOf = (id: string, polls = pollsWith(), now = NOW) => {
    const provider = SEED_CATALOG.providers.find((candidate) => candidate.id === id);
    if (!provider) throw new Error(`The catalog has no ${id}.`);
    return providerPosture(SEED_CATALOG, provider, polls, now);
  };

  test("a provider's own posture holds the components that its status page lists", () => {
    const polls = pollsWith({
      [FEED.claude]: withComponents("statuspage/claude-open-incident.json", {
        rwppv331jlwc: "partial_outage",
        yyzkbfz2thpt: null,
      }),
    });
    expect(postureOf("anthropic", polls)).toEqual({
      kind: "component",
      items: [
        { name: "Claude API (api.anthropic.com)", state: "Operational" },
        { name: "Claude Console (platform.claude.com)", state: "Operational" },
        { name: "claude.ai", state: "Degraded" },
      ],
      platforms: [],
    });
  });

  test("a component that several products share counts once", () => {
    const names = postureOf("cohere").items.map(({ name }) => name);
    expect(names).toHaveLength(22);
    expect(names.filter((name) => name === "All Endpoints")).toHaveLength(1);
  });

  test("two components with the same name both count", () => {
    const names = postureOf("openai").items.map(({ name }) => name);
    expect(names).toHaveLength(29);
    expect(names.filter((name) => name === "Login")).toHaveLength(2);
  });

  test("components without a fresh reading are unknown", () => {
    const later = new Date(NOW.getTime() + 16 * 60_000);
    const states = postureOf("deepseek", pollsWith(), later).items.map(({ state }) => state);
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
